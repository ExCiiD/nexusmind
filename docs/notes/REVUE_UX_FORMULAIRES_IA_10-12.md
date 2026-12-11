# Revue UX : formulaires, navigation, architecture, charge d'information (10/12)

**Statut : phase 1, audit en lecture seule. Aucun code modifié, rien commité.** La phase 2 (code) attend la validation de l'utilisateur.

**Demande** (DECISIONS 10/12, « Revue UX : formulaires et architecture ») :
- des formulaires plus beaux, simples et faciles, où l'on voit le résultat final au lieu de remplir une boîte de texte ;
- moins de va-et-vient entre les pages ;
- chaque page et chaque onglet redéfinis (où, pourquoi) ;
- ne pas noyer l'utilisateur d'informations.

**Cadre respecté :**
- pas de refonte d'ensemble : la sidebar Solo/Équipe, les fusions de pages et les nouveaux noms ont été refusés le 06/12, et l'on garde l'organisation actuelle ;
- pas de formulaire générique ;
- pas de vide ni de chevauchement ;
- page qui tient à l'écran, avec défilement interne ;
- pas de courbe décorative ;
- Lobby (cartes), calendrier du Planning et KPI de l'Empreinte verrouillés ;
- jargon LoL en anglais.

**Méthode.**
- Captures réelles dans le harness (`.harness/`, port 5199) à 1440, avec les rôles coach et joueur, plus 1024 et 1920 pour les pages les plus chargées : 30 pages et 11 formulaires ouverts.
- Inventaire du code : environ 70 formulaires et dialogues, toutes les routes, tous les onglets, tous les liens entre pages.

**Dossiers :**
- captures « avant » : `docs/notes/revue-ux-10-12/avant/` ;
- visuels « après » : `docs/notes/revue-ux-10-12/apres/` (sources HTML dans `apres-src/`, posées sur les vraies captures) ;
- scripts : `.harness/_revueux1012*.mjs`.

---

## 0. Les 5 changements prioritaires (à valider)

Classés par impact : fréquence d'usage × fatigue évitée.

| # | Changement | Pourquoi | Visuel |
|---|---|---|---|
| 1 | **Mon bilan, étape Rétrospection : puces pré-remplies + aperçu en direct de la carte de bilan** (même principe pour Faits de jeu et Plan) | C'est exactement la plainte : 3 grandes boîtes de texte vides, sans savoir à quoi ressemble le résultat | `apres/1-bilan.png` |
| 2 | **Planning : créer un créneau dans un panneau à droite**, avec le créneau en pointillés dans la grille pendant qu'on remplit, au lieu du pop-up plein écran | C'est le formulaire le plus dense (environ 20 champs en scrim) et il cache la semaine qu'on est en train de planifier | `apres/2-planning.png` |
| 3 | **Sidebar : 20 → 18 entrées, sans nouvelle section ni nouveau nom.** Replays extérieurs devient un onglet de Revue ; Labo d'équipe devient un onglet de Stats collectives ; Planning monte ; Management s'affiche « Mon espace » pour un joueur | À 1024 px, le menu défile et Planning est sous le pli ; deux entrées sont des sous-vues d'une page voisine | `apres/3-sidebar.png` |
| 4 | **Revue s'ouvre sur « À revoir »** (les parties en attente, avec « Micro-review 45 s » en un clic) | Le badge « 4 en attente » mène aujourd'hui à « Parties annotées », un écran presque vide : il faut un onglet de plus pour la tâche n° 1 du joueur | `apres/4-revue.png` |
| 5 | **Fiche matchup : la vraie tuile du tableau se redessine pendant qu'on remplit**, dans les 300 px vides sous le Récap | On remplit plus de 10 champs sur 4 onglets sans voir ce que donnera la tuile ; il y a aussi un trou de mise en page | `apres/5-matchup.png` |

Deux décisions d'architecture accompagnent ces changements (§ 3) :
- **« Ce que le staff attend de moi » à un seul endroit**, Mon plan, alors que c'est aujourd'hui éparpillé sur 3 pages ;
- **un seul foyer pour l'insight principal**, alors que la même phrase (« Mort avant un objectif… ») est affichée sur 4 pages.

### Avant → après (captures réelles)

**1. Mon bilan**

![avant](revue-ux-10-12/avant/plan_bilan_coach_1440.png)
![après](revue-ux-10-12/apres/1-bilan.png)

**2. Nouveau créneau**

![avant](revue-ux-10-12/avant/dlg_planning_nouvel_evenement_1440.png)
![après](revue-ux-10-12/apres/2-planning.png)

**3. Sidebar**

![après](revue-ux-10-12/apres/3-sidebar.png)

**4. Revue**

![avant](revue-ux-10-12/avant/review_coach_1440.png)
![après](revue-ux-10-12/apres/4-revue.png)

**5. Fiche matchup**

![avant](revue-ux-10-12/avant/dlg_matchup_sheet_1440.png)
![après](revue-ux-10-12/apres/5-matchup.png)

---

## 1. Audit des formulaires

### 1.1 Constat d'ensemble

- **Presque aucun formulaire ne montre son résultat.** Les exceptions sont :
  - l'éditeur d'annonce LFT : on modifie directement l'image, c'est le modèle à suivre ;
  - la personnalisation du profil ;
  - le choix de skin ;
  - l'aperçu du plan à la dernière étape du bilan ;
  - la vérification de bracket.
- **Il reste du texte libre là où un choix suffirait :**
  - la draft manuelle demande 13 champs de champions tapés à la main ;
  - les 3 zones de la rétrospection ;
  - les horaires « 12:34 » tapés dans les commentaires coach.
- **Il reste des contrôles natifs, au rendu « 2012 » :**
  - `<select>` bruts : 5 dans les pop-ups LFT, plus le clip, l'import en masse du scouting et l'assistant de review externe ;
  - dates natives : plan de développement, draft manuelle, création de session ;
  - 3 modales faites main dans Session (fin, annulation, modification) et le partage Discord de session, sans piège de focus ni Échap.
- **La validation se fait surtout par un bouton grisé**, sans dire ce qui manque. Seuls « Assigner un objectif », le tournoi, les heures et le Riot ID ont des erreurs en ligne.
- **Des formulaires sont déjà bien faits et restent tels quels :**
  - la création de tâche, une ligne en ligne : titre, assigné, échéance (`avant/dlg_management_nouvelle_tache_1440.png`) ;
  - le KPI suivi, qui affiche la valeur actuelle avant la cible (décision du 10/12, déjà en place, `avant/dlg_coaching_suivi_points_1440.png`) ;
  - le check-in bien-être en pastilles ;
  - la micro-review en QCM.

### 1.2 Inventaire et motif proposé

Légende des motifs :
- **AP** : aperçu en direct du résultat ;
- **IN** : édition directe sur le résultat (en ligne) ;
- **PR** : valeurs par défaut et pré-remplissage ;
- **CH** : puces et sélecteurs au lieu de texte libre ;
- **PD** : divulgation progressive (« plus d'options »).

« Voit le résultat ? » répond à la question : l'utilisateur voit-il le résultat pendant qu'il remplit ?

#### Solo (joueur)

| Formulaire (où) | Ce qu'on remplit | Résultat, et où on le voit | Voit le résultat ? | Proposition |
|---|---|---|---|---|
| **Mon bilan**, 6 étapes (`/plan/bilan`) | Rétrospection : 3 zones de texte. Faits : N champs. Points : puces de fondamentaux. Où en es-tu : échelles 1–10. Focus : puces de KPI. Plan : puces, note et nombre de semaines | La carte de bilan dans Mon plan › Mon bilan, puis le plan en cours | Partiel : seulement à l'étape Plan | **AP + CH + PR**. Visuel 1 : puces pré-remplies par les stats de la période (« Farm en hausse 6,4 CS/min », « Morts avant 10 min 5/15 », « AFK 2 games »), une seule ligne libre facultative, et la carte de bilan à droite à toutes les étapes. Faits de jeu : partir des moments détectés de la période (puces) au lieu d'un titre vide |
| **Session à objectifs**, 2 étapes (`/session`) | Fondamental (sélecteur), objectifs perso (N champs), date native, KPI (cases), note | La carte de session active | Non | **AP** : la carte « Session en cours » (objectif, KPI) se construit en haut à mesure. **CH** : la date devient une puce de date |
| Fin, modification et annulation de session | Conclusion (texte), objectifs atteints | L'analyse dans Historique | Non | Passer sur le dialogue commun (Radix). **PR** : objectifs cochés d'après les parties |
| **Revue post-partie** (`/review`) | KPI chiffrés, bloc-notes, notes de timeline | La review dans Historique et la fiche de partie | Non | **IN** : les notes de timeline se posent déjà sur la barre ; le bloc-notes passe derrière « + note libre » (**PD**) |
| Micro-review (panneau de la Revue) | QCM par moment, « Autre cause », extras | Le Codex et les stats d'erreurs | Contexte oui | Garder. Remplacer les champs bruts par les composants communs |
| « Une erreur que la micro-review a ratée » | Tag, heure tapée, note | Une ligne d'erreur | Non | **PR** : l'heure vient de la tête de lecture, sans la taper |
| « Demander une review » | Groupe, message | Une demande dans les reviews du coach | Non | **PR** : message type en puces (« Mes trades niveau 2 », « Ma vision ») + ligne libre |
| Assistant de review externe, 5 étapes | URL, nom, tag, `<select>` brut, parties, KPI | `/external-review/:id` | Non | Réduire à 2 étapes (source → parties). **CH** à la place du `<select>` |
| **Fiche matchup**, 4 onglets (`/matchups/sheet`) | Récap, prio, summoners, items, ordre des sorts, 3 zones trades/patterns/général, timings, 3 zones wincon (plus de 10 en texte libre) | La tuile du tableau et la fiche | Non | **AP**, visuel 5 : la vraie tuile se redessine. **PD** : « L'essentiel » d'abord, le reste replié (c'est déjà le texte du sous-titre : « Remplis ce qui compte ») |
| Éditeur de runes, import, partage | Nom, portée, runes | La carte de runes | Oui (l'arbre) | Garder |
| Clip « Valider le clip » | Titre, choix de destination, `<select>` du webhook | Le clip, YouTube ou Discord | Non | **AP** : vignette du clip + titre ; **CH** pour le webhook |
| « Envoyer au coach », partage Discord | Groupe, URL YouTube | Un élément chez le coach | Non | **PR** : URL reprise de la source (déjà fait) ; aperçu de la ligne telle que le coach la verra |
| Plan de développement : note du joueur | Une zone de texte par axe | Une note sur la carte | Oui (en ligne) | Garder (**IN**) |
| Check-in bien-être | 3 échelles + note | L'historique dans Bien-être | Non | Garder (pastilles) |
| Personnaliser le profil | Icône, bannière, titre, bio | La carte de profil | **Oui** | Modèle à suivre |
| Mes dispos (Planning, Mon espace) | Par jour : Habituel/Dispo/Indispo, heures, note | Les cases vertes du Planning | Non | **IN** : peindre directement une bande de 7 jours × heures (glisser), avec l'aperçu « Créneaux communs » qui se met à jour. Les habitudes restent en onglet |

#### Équipe et staff

| Formulaire (où) | Ce qu'on remplit | Résultat, et où on le voit | Voit le résultat ? | Proposition |
|---|---|---|---|---|
| **Nouveau créneau**, pop-up du Planning | Jour, heures, type (11 choix), intitulé, notes. Pour un scrim : adversaire, tag, OP.GG multi, 5 rôles × Riot ID, roster | Le bloc dans la grille, l'inspecteur, Organisation, et « Prochain scrim » chez les joueurs | Non (il cache la grille) | **AP + PR + PD**, visuel 2 : panneau à droite (la grille ne bouge pas, décision du 06/12), créneau en pointillés, adversaires connus en puces, roster pré-rempli, « Plus d'options » replié, aperçu de la carte côté joueur |
| Nouveau tournoi, 4 onglets | Nom, dates, couleur, logo, format, BO, équipes, rappel… | La fenêtre du tournoi et les événements | Non | **AP** : la mini-carte du tournoi (logo, couleur, format) dans l'en-tête du dialogue ; **PD** : rappel et 3e place repliés |
| Organiser les matchs, résultat, placement | Lignes jour/match, scores | Le bracket | Partiel | Remplacer les nombres bruts par des stepper |
| Créer une tâche | Titre, assignés, échéance | Une ligne dans Tâches et Mon espace | Oui (en ligne) | Garder |
| **Assigner un objectif** (Coaching › Joueurs) | Objectif + liste, consigne + puces, échéance | La carte dans Mon plan du joueur | Non | **AP** : à droite, « Ce que verra Nyra » (la carte telle qu'elle apparaît dans Mon plan › Objectifs du coach). Le reste ne change pas (décision du 03/12) |
| Plan de développement : nouveau plan, ajout d'un axe | Titre, 2 dates natives, fondamental + cible | La carte du plan | En ligne | **CH** : dates en puces ; fondamental en puces de famille |
| Suivi équipe : point, note, ordre du jour, KPI | Titre, échéance, KPI, ligne | Une ligne ou une courbe | Partiel | Garder ; `<select>` de statut → puces |
| Essais : ajouter un candidat, évaluer | Nom, Riot ID, région, rôle, dates, notes ; environ 10 critères + notes | La fiche d'essai | Notes des autres en info-bulle | **AP** : mini-fiche candidat (rôle, rang) en tête ; **PD** sur les notes par critère |
| **Annonce LFT** | Zones cliquables sur l'image | L'image PNG | **Oui (WYSIWYG)** | Modèle à suivre. À corriger : les `<select>` bruts des pop-ups, et **« + Texte libre » chevauche « + Tags »** sur l'image (`avant/dlg_lobby_lft_1440.png`, règle « pas de chevauchement ») |
| **Draft manuelle** (Draft Sim › Journal) | Adversaire, date native, 2 bans, 10 picks, tous tapés à la main | Une ligne du journal | Non | **CH + AP** : grille de draft (5 bans et 5 picks par side) avec un sélecteur de champion, la même que Draft Sim ; c'est la draft elle-même qu'on remplit (**IN**) |
| Scouting : adversaire, joueur, import en masse | Nom, IGN, tag, région, rôle ; collage et `<select>` | L'équipe adverse et son pool | Après coup | **PR** : coller un lien OP.GG multi remplit les 5 joueurs (le champ existe déjà dans le pop-up scrim) |
| Dossier adverse | Style, 5 bans, plan de jeu | Le dossier publié | En ligne | Bans en sélecteur de champion (**CH**) |
| Préparation de session (staff) | Objectif et note par joueur, draft, message | La vue de prép du joueur | Partiel (mode aperçu) | Rendre l'aperçu joueur visible en permanence à côté (**AP**) |
| Notes de réunion et de review | 1–2 zones de texte | Le résumé dans l'historique | Non | Garder (c'est du vrai texte libre) |
| Nouvelle session VOD, commentaires, actions | Titre, URL, scrim ; commentaire, heure tapée | La session VOD | Non | **PR** : heure prise sur le lecteur ; scrim en puces |
| Rapport hebdo | Mode, tournois, texte | L'URL partagée | Non | **AP** : aperçu du rapport tel que partagé |
| **Publier une annonce** | **Aucun formulaire** : le bouton a été retiré du Planning le 06/12 et n'a été remis nulle part (`announcementsCreate` n'est jamais appelé) | Les annonces affichées dans Mon espace, Organisation et les bulles | — | **À décider** : « + Annonce » dans Management › Organisation, là où les annonces s'affichent déjà, avec l'aperçu de la bulle (**AP**) |

#### Compte

| Formulaire | Proposition |
|---|---|
| Paramètres (6 onglets, enregistrement automatique) | Remplacer les champs bruts (nom de jeu, tag, webhook, `hh:mm`) par les composants communs. Pas de changement de structure |
| Signaler un bug ou proposer | **PR** : page courante et version jointes automatiquement ; type en puces (bug / idée) |
| Invitations, mot de passe, suppression de compte | Garder |

### 1.3 Composants à généraliser (phase 2)

Tout existe déjà dans `components/ui/game-controls.tsx`, `date-picker.tsx`, `clock-field.tsx` et `select.tsx`. Ce qui manque :
- **`LivePreviewPane`** : une colonne d'aperçu à droite qui rend le vrai composant résultat (carte de bilan, tuile de matchup, carte d'objectif, bloc d'événement). Un seul composant, réutilisé.
- **`ChampionPicker`** : celui de Draft Sim, réutilisé dans la draft manuelle, le dossier et le scouting.
- **Suggestions en puces** : une `ToggleChip` avec une source (« 5/15 ») et une puce « + avec tes mots » qui ouvre une ligne.
- Le remplacement systématique des `<select>`, des dates natives et des 3 modales faites main.

### 1.4 Règle transversale : une rangée de puces ne grandit jamais avec les données

Question de l'utilisateur sur le champ « Adversaire », le 10/12 : « il se passe quoi s'il y a une équipe en plus ? ça va s'ajouter en succession à chaque fois ? comment ça se passe s'il y a 10 équipes ? »

**Règle (à valider)**

Une rangée de puces dont le nombre d'éléments dépend des données (équipes, joueurs, champions, tags, groupes, tournois…) suit ces 4 points :
- elle **tient sur une seule ligne et ne passe jamais à la ligne** ;
- elle affiche **les 3 éléments les plus récents ou les plus fréquents** ;
- elle finit par une puce **« +N ▾ »** qui ouvre un **sélecteur avec recherche** : logo ou initiales, date de la dernière utilisation, tri par récence ;
- l'action **« + Nouveau… » vit en bas de ce sélecteur**, jamais comme un champ à part sous la rangée.

Le panneau garde donc la même hauteur avec 3 ou 30 éléments.

Les ensembles **fermés et courts** gardent toutes leurs puces : BO1/3/5, lanes, verdicts de matchup, Moi/Lui/Égal. Seule condition : ils tiennent sur une ligne. Sinon, les 3 plus utilisés + « Autre ▾ ».

Visuel `apres/6-adversaire.png` : le panneau du n° 2 avec 14 équipes connues et le sélecteur ouvert, filtré sur « k ». Le visuel n° 2 a été corrigé avec la même règle : la ligne Type devient « Scrim · Tournoi · VOD · Autre ▾ », et Adversaire « Kryptos · Karmine · Aegis · +11 ▾ ».

![après](revue-ux-10-12/apres/6-adversaire.png)

**Toutes les rangées de l'app qui grandissent avec les données**

| Rangée | Fichier | Aujourd'hui | Après |
|---|---|---|---|
| Planning › créneau › **Adversaire** | `components/Planning/EventPopup.tsx` (`MatchEventFields`, l. 35) | Menu « Équipe connue » + champs « Nouvelle équipe » à côté | 3 récents + « +N ▾ » (sélecteur avec « + Nouvelle équipe ») |
| Planning › créneau › **invités et essais** | `EventPopup.tsx` l. 148–260 | Cases à cocher, une par invité | Les invités par défaut cochés + « +N ▾ » |
| Planning › créneau › **Type** (11 types) | `EventPopup.tsx` | 4 grandes tuiles + 7 puces sur 2 lignes | 3 types les plus utilisés du groupe + « Autre ▾ » |
| Planning › créneau › **tournoi** | `components/Tournaments/TournamentFields.tsx:88` | Liste des tournois | Tournoi en cours + « +N ▾ » (« + Nouveau tournoi » dedans) |
| Management › Tâches › **assignés** | `pages/Coaching/TeamOpsSection.tsx:201-204` | Une puce par membre, avec staff et essais | « Toute l'équipe » + 3 derniers assignés + « +N ▾ » |
| Coaching › Joueurs › **barre du roster** | `pages/Coaching/PlayersSection.tsx:110` (`FramedTabs wrap`) | Un onglet par joueur, passe à la ligne avec subs et essais | 5 titulaires + « Subs et essais ▾ » |
| Coaching › Joueurs › **consignes préfaites** | `PlayersSection.tsx:390` | Une puce par consigne existante, grandit à chaque objectif | 3 plus utilisées + « +N ▾ » |
| Coaching › Review VOD › **lier un scrim** | `pages/Coaching/VodReviewSection.tsx:166` | Menu de tous les scrims | 3 derniers scrims + « +N ▾ » |
| Coaching › Rapport hebdo › **tournois** | `pages/Coaching/WeeklyReportSection.tsx:186, 204` | Menu de tous les tournois | Tournoi en cours + « +N ▾ » |
| **Choix du groupe** (Envoyer au coach, Fiches matchup › Équipe) | `components/Share/SendToCoachDialog.tsx:159`, `pages/Matchups/TeamBoards.tsx:54` | Un segment par groupe | Groupe actif + « +N ▾ » au-delà de 3 |
| Historique › **comptes** | `pages/History/HistoryPage.tsx:380` | Une puce par compte lié | Compte principal + « +N ▾ » au-delà de 3 |
| Fiches matchup › **Mes champions** | `pages/Matchups/MatchupsPage.tsx` (colonne de gauche) | Liste verticale qui s'allonge | Garder la liste (verticale, défilement interne), recherche au-delà de 8 |
| Fiches matchup › **builds de runes** | `pages/Matchups/RunesPanel.tsx`, `MatchupEditor.tsx:88` | Cartes de builds par keystone | Garder le regroupement par keystone ; 3 builds par keystone + « +N » |
| Mon bilan › **fondamentaux et KPI** (et les puces suggérées du visuel 1) | `pages/Plan/PersonalReviewPage.tsx:411, 617, 635` | Toutes les puces de la famille | 5 suggestions les plus pertinentes + « Autres ▾ » (le visuel 1 montre le principe, le code limitera à 5) |
| Annonce LFT › **tags** | `components/lft/LftPopups.tsx:212` | Une puce par tag | 3 tags + « +N » |
| Micro-review › **tags d'erreur** | `components/MicroReview/TagAutocomplete.tsx` | Déjà une recherche | Conforme |
| Paramètres › **webhooks Discord**, comptes liés | `pages/Settings/SettingsPage.tsx:1022, 1683` | Liste en cartes | Conforme (liste de gestion, pas une rangée de choix) |

---

## 2. Audit de la navigation

### 2.1 Tâches fréquentes : nombre de pages et d'onglets

Départ depuis le Tableau de bord. P = changements de page, O = changements d'onglet.

| Rôle | Tâche | Chemin aujourd'hui | P | O | Après la proposition |
|---|---|---|---|---|---|
| Joueur | Revoir la dernière partie | Fin de partie (automatique) ou « Revoir la partie » | 0–1 | 0 | inchangé |
| Joueur | Micro-review depuis le menu | Revue → **onglet « Revue »** (la page s'ouvre sur « Parties annotées ») | 1 | 1 | 1 / 0 (n° 4) |
| Joueur | **Voir ce que le staff me demande** | Mon plan › Objectifs du coach ; Management › Mon espace (tâches) ; Coaching › Équipe (points du suivi) ; Coaching › Mon plan de développement (doublon de Mon plan) | **3** | 2 | **1 / 1** (§ 3.3) |
| Joueur | Mes dispos | Planning › « Mes dispos », ou Management › Mon espace | 1 | 0 | inchangé |
| Joueur | Faire son bilan | Mon plan › Mon bilan › Commencer | 2 | 1 | inchangé (le formulaire change, n° 1) |
| Joueur | Préparer un matchup | Fiches matchup → tuile | 2 | 0 | inchangé |
| Joueur | Prochain événement d'équipe | Tableau de bord, carte « Prochain scrim » (en onglet sous 1280 px) | 0 | 0–1 | inchangé |
| Coach | Planifier un scrim | Planning › Nouvel événement ou « + Scrim » | 1 | 0 | inchangé (le formulaire change, n° 2) |
| Coach | Assigner un objectif | Coaching (s'ouvre sur Champion Pool) › Joueurs › joueur › « Assigner » | 1 | 1 + choix | 1 / 0 si Coaching s'ouvre sur Joueurs pour le coach |
| Coach | Revoir une session d'équipe | Sessions d'équipe › Historique › ligne › « Ouvrir la fiche » | 2 | 0 | inchangé |
| Coach | Demander une POV | Coaching › Joueurs › joueur › Notes et diagnostics | 1 | 2 + choix | 1 / 1 |
| Coach | Suivi de la semaine | Coaching › Suivi équipe › Cette semaine | 1 | 1 | inchangé |
| Manager | Créer une tâche | Management (Organisation) › « + Tâche » (bascule sur Tâches) | 1 | 1 auto | inchangé |
| Manager | **Publier une annonce** | **Impossible** (aucun formulaire) | — | — | Management › Organisation |
| Manager | Moral de l'équipe | **Masqué pour le rôle manager** (Bien-être et Vue d'ensemble sont réservés au staff qui joue avec l'équipe) | — | — | **à décider** (RGPD art. 9 : à confirmer avec Cyber) |
| Analyste | Dossier adverse | Coaching › Scouting › adversaire | 1 | 1 | inchangé |
| Analyste | Saisir une draft | Coaching › Draft Sim › Journal › « à la main » | 1 | 2 | inchangé (le formulaire change, § 1.2) |
| Analyste | Importer un .rofl externe | Replays extérieurs → import → fiche | 1–3 | 0 | Revue › Externes (même parcours) |

### 2.2 Les endroits où l'on jongle entre les pages

1. **« Ce qu'on attend de moi » sur 3 pages** pour un joueur : Mon plan, Management › Mon espace et Coaching. Les objectifs du coach apparaissent même **4 fois** : Mon plan › Objectifs du coach, Coaching › Mon plan de développement, Management › Mon espace et le Tableau de bord (« Conseils du coach »).
2. **Revue** : le badge du menu ne mène pas à ce qu'il compte.
3. **Les mêmes stats d'équipe dans 7 endroits** : Stats collectives, Sessions d'équipe (bande de chiffres), la fiche de session, Suivi équipe › Points et KPI, Labo d'équipe, Profil (tournois et scrims), Essais. Les 03/12 et 10/12 ont déjà séparé Stats collectives (tendances) et Sessions d'équipe (session par session). Il reste le Labo d'équipe, isolé dans le menu.
4. **Le même insight sur 4 pages** : « Mort avant un objectif est ton erreur principale… » s'affiche dans Mon plan (Ta priorité n° 1), Statistiques › Ta semaine (Focus), le brief de Session et la carte de pattern du Tableau de bord.
5. **Les dispos à 3 endroits** : Planning › Mes dispos, Mon espace › Mes dispos (une liste éditable en ligne) et Organisation › dispos. C'est voulu (décision du 20/11 : les dispos du joueur dans sa page). Les deux éditeurs doivent devenir **le même composant**.
6. **Les essais à 3 endroits** : Management › Essais, Lobby › Subs & essais et la fiche `/trial`. Le Lobby montre, Management gère : c'est cohérent, mais le Lobby doit renvoyer à Management au lieu de dupliquer les actions.
7. **Un nom incohérent** : en haut du Tableau de bord, « Toutes tes stats → **Analyse** » et « Rang SoloQ … **Analyse** › » mènent à la page nommée **Statistiques** dans le menu. Il faut écrire « Statistiques » partout (« Analyse » reste le nom de l'onglet).
8. **Coaching s'ouvre sur Champion Pool pour le coach**, alors que ses tâches fréquentes sont Joueurs et Suivi équipe : 1 à 2 onglets de plus à chaque visite.

---

## 3. Architecture de l'information

### 3.1 Sidebar avant et après

Visuel `apres/3-sidebar.png` (à gauche la vraie barre, à droite les versions staff et joueur).

| Avant (20 entrées, groupe actif) | Après (18) | Où va ce qui part |
|---|---|---|
| **Entraînement** : Tableau de bord, Mon plan, Fiches matchup, Session, Enregistrements | identique | — |
| **Analyse** : Revue, Historique, Statistiques, Labo d'erreurs, Replays extérieurs | Revue, Historique, Statistiques, Labo d'erreurs | **Replays extérieurs** devient l'onglet **Revue › Externes**, avec les reviews externes. `/external/*` est gardé |
| **Équipe** : Lobby, Management, Coaching, Stats collectives, Sessions d'équipe, Labo d'équipe, Planning | Lobby, **Planning**, Management (« **Mon espace** » pour un joueur), Coaching, Stats collectives, Sessions d'équipe | **Labo d'équipe** devient l'onglet **Stats collectives › Erreurs d'équipe**, avec les filtres partagés (décision du 10/12). `/team-lab` redirige |
| **Compte** : Profil (avatar), Paramètres, Aide, DevAdmin | identique | — |

Ce qui n'est **pas** proposé, par respect du 06/12 : pas de sidebar Solo/Équipe, pas de nouveau nom de section, pas de fusion de deux vraies pages en une.

### 3.2 Chaque page et chaque onglet

Format : **but en une phrase** · public · ce qui y vit · ce qui part ou change.

**Entraînement**
- **Tableau de bord** : « Où j'en suis maintenant et quoi faire ensuite. » · Tous.
  - Y vivent : la dernière partie, le rang, l'Empreinte (KPI verrouillés), l'objectif, le prochain scrim, les conseils du coach, le bilan de la semaine.
  - Changement : le pattern quitte la carte (son foyer devient Mon plan, § 3.4) ; les liens d'en-tête disent « Statistiques ».
- **Mon plan** : « Ce que je travaille, et ce que mon staff attend de moi. » · Joueur.
  - Onglets : Focus & expériences · Mon bilan · **Mon coach** (ex « Objectifs du coach » : objectifs, plan de développement, **tâches qui me sont assignées**, **points du suivi qui me concernent**) · Plan de développement (déjà présent : il fusionne dans « Mon coach » s'il ne reste pas assez de contenu, décision du 20/11 sur les onglets presque vides).
  - À 1600 px et plus, les 3 colonnes ne changent pas (décision du 10/12).
- **Fiches matchup** : « Préparer mes matchups avant de jouer. » · Joueur (ordinateur). Formulaire changé (n° 5).
- **Session** : « La session en cours : parties, brief, entre deux parties. » · Joueur.
  - Le brief ne répète plus le Focus de Mon plan : il en montre une ligne avec un lien.
- **Enregistrements** : « Mes vidéos et clips. » · Joueur. Inchangé.

**Analyse**
- **Revue** : « Revoir mes parties. » · Joueur et coach.
  - Onglets : **À revoir** (par défaut) · Parties annotées · **Externes** (reviews externes + replays .rofl).
- **Historique** : « Toutes mes parties, groupées par session. » · Joueur. Inchangé sur le fond ; allégé (§ 4).
- **Statistiques** : « Comprendre mon jeu dans la durée. » · Joueur.
  - Analyse · Progression · Succès.
  - Les 8 pilules d'Analyse deviennent des cadres (décision du 10/12) et passent à **5** (§ 4).
- **Labo d'erreurs** : « Mes erreurs qui coûtent le plus, et où les revoir. » · Joueur. Inchangé.

**Équipe**
- **Lobby d'équipe** : « L'identité du roster. » · Tous. Cartes verrouillées.
  - Roster · Subs & essais · Salle des trophées.
  - Les actions sur les essais renvoient à Management › Essais.
- **Planning** : « Quand on joue, qui est là. » · Tous. Calendrier (grille verrouillée) · Tournois.
  - La création de créneau passe en panneau (n° 2).
- **Management** (staff) ou **Mon espace** (joueur) : « Faire tourner le groupe. »
  - Staff : Vue d'ensemble · Bien-être · Tâches · Essais · Groupes ; manager : Organisation (+ **Annonce**).
  - Joueur : Mon espace (cette semaine, dispos, bien-être, annonces) · Groupes.
  - Changements : **les objectifs du coach quittent Mon espace** (ils sont dans Mon plan › Mon coach) ; « Mes tâches » reste (c'est la liste à cocher), et Mon plan en montre le compteur et l'échéance la plus proche.
- **Coaching** : « Préparer et revoir le jeu de l'équipe. » · Staff, puis joueurs en lecture.
  - Pour un joueur, « Mon plan de développement » **disparaît** (doublon de Mon plan).
  - **Onglet par défaut pour le coach : Joueurs** ; pour l'analyste : Scouting ; sinon Champion Pool.
- **Stats collectives** : « Les tendances de l'équipe sur toutes nos parties. » · Tous.
  - Récap · Parties · Joueurs · Fiche joueur · Objectifs · **Erreurs d'équipe** (ex Labo d'équipe).
- **Sessions d'équipe** : « Ce qui s'est passé, session par session. » · Tous.
  - Historique · À revoir · Reviews et notes. Inchangé.

**Compte** : Profil (avatar) · Paramètres · Aide · DevAdmin. Inchangé.

### 3.3 « Ce que mon staff attend de moi » : une seule porte

Aujourd'hui, ces demandes sont sur 3 pages et 4 vues, avec 4 affichages des mêmes objectifs (`avant/coaching_player_1440.png`, `avant/plan_coach_1440.png`, `avant/management_player_1440.png`).

**Proposition :** l'onglet **Mon plan › Mon coach** rassemble les objectifs, le plan de développement, les tâches qui me sont assignées et les points du suivi. Les autres endroits gardent un **résumé d'une ligne qui renvoie à cet onglet** :
- le Tableau de bord (« Conseils du coach ») ;
- Mon espace (« 3 demandes de ton coach › ») ;
- le badge du menu Mon plan : « 3 du coach » au lieu de « 2 obj. ».

### 3.4 Un foyer par insight

L'insight principal (« Mort avant un objectif… ») a **un seul foyer complet : Mon plan › Focus**. Ailleurs, une ligne au plus :
- Statistiques › Ta semaine garde **les chiffres**, pas la phrase de conseil ;
- le brief de Session dit « Ton focus : Contrôle de la vision › » ;
- le Tableau de bord garde l'objectif en cours.

---

## 4. Charge d'information : les écrans qui noient

Mesures sur les captures 1440 × 900 : mots visibles dans la zone principale.

| Écran | Mots | Ce qui reste visible par défaut | Ce qui passe derrière « plus de détails » |
|---|---|---|---|
| **Statistiques › Analyse** (`avant/stats_coach_1440.png`, 966) | 966 | 2 niveaux d'onglets (3 + 8 pilules). Garder : Ta semaine (le titre et les 3 chiffres), Priorité de la semaine, Progrès | Les 4 cartes d'insights → seule la 1re est dépliée ; « Patterns détectés » → un lien vers Labo d'erreurs. **Sections : 8 → 5** (Ta semaine · Ce qui te fait gagner · Champions · Habitudes et matchs · Tempo) ; « Tes leviers » rejoint « Ce qui te fait gagner », « Profil » et « Moyennes » passent derrière « Toutes les moyennes » dans Champions et Habitudes |
| **Historique** (956) | 956 | Résultat, champion, K/D/A, durée, date, statut de revue | La colonne « Pire moment » (la même phrase répétée sur chaque ligne de la capture) est montrée au survol ou dans la ligne dépliée ; les 4 actions par ligne (Revue / Stats / Fiche / supprimer) ne gardent que **Revue**, le reste en menu « ⋯ » ; « Partager » et la copie par session vont dans le menu de session |
| **Planning** (897) | 897 | La grille (verrouillée), Dispos des joueurs, Créneaux communs | Le texte « 5/5 DISPO » répété dans chaque bloc vert → la couleur suffit, le chiffre au survol (à valider : touche au rendu de la grille, donc décision de l'utilisateur) |
| **Tableau de bord** (332, mais 9 blocs + 3 liens + bandeau) | — | Dernière partie, rang, Empreinte, objectif, prochain scrim | « Bilan de la semaine » et « Conseils du coach » passent en une ligne chacun quand ils n'ont rien de nouveau ; le bandeau « Session lancée automatiquement » se ferme pour la session, pas à chaque page |
| **Mon plan › Focus** (308) | 308 | Ta priorité n° 1, l'expérience en cours | « Aussi à surveiller » (3 cartes) → replié avec le nombre ; « Calibration flash » → seulement quand elle est due (aujourd'hui elle est en tête à chaque visite) ; « Historique des expériences » → onglet ou repli |
| **Management › Vue d'ensemble** (9 colonnes) | 268 | Joueur, forme, indice de perf, reviews, alertes | Humeur, cette semaine, erreur dominante, objectif → dans la boîte dépliée du joueur (« boîte par joueur », 06/12) |
| **Session** (374) | 374 | Les parties de la session, le bilan en cours, Revoir la dernière partie | Le brief de l'assistant (doublon de Mon plan) → une ligne ; « Importer depuis l'historique », « Partager » → menu « ⋯ » |
| **Fiches matchup** (407 mots, 96 boutons) | — | Champion, lane, recherche, verdicts | Les rangées de filtres de runes → derrière « Filtres » ; les tuiles « Pas encore de récap » sont regroupées en bas (« 45 à remplir ») |
| **Stats collectives** | 194 | Récap | Rien à retirer ; la rangée de filtres est longue mais utile (décision du 10/12) |

Mesures et captures à 1024 et 1920 : `avant/*_1024.png` et `avant/*_1920.png`.
- À 1024, **le menu défile** : Sessions d'équipe, Labo d'équipe et Planning sont sous le pli. Les 18 entrées proposées tiennent sans défiler.
- À 1920, l'espace en plus est bien utilisé ; pas de remarque.

---

## 5. Autres constats relevés en passant

- **Chevauchement** dans l'éditeur LFT : « + Texte libre » est posé sur « + Tags », en bas de l'image (`avant/dlg_lobby_lft_1440.png`).
- Le bandeau « Session lancée automatiquement » recouvre le bas du brief de Session (`avant/session_coach_1440.png`), alors que la règle est qu'aucun élément flottant ne recouvre le contenu.
- 3 modales faites main dans `SessionPage.tsx` (lignes 641, 698, 737), sans focus ni Échap.
- Le manager n'a aucun accès au moral de l'équipe : est-ce voulu ? (voir les décisions à valider).

---

## 6. Décisions à valider par l'utilisateur

1. **Les 5 changements prioritaires** (§ 0) : tous, ou lesquels.
2. **Sidebar 20 → 18** : Replays extérieurs devient Revue › Externes ; Labo d'équipe devient Stats collectives › Erreurs d'équipe ; Planning monte ; « Mon espace » pour un joueur.
3. **Mon plan › « Mon coach »** comme seule porte « ce que le staff attend de moi » ; l'onglet Coaching › « Mon plan de développement » disparaît pour le joueur.
4. **Annonces** : remettre « + Annonce » dans Management › Organisation (il n'existe plus aucun moyen d'en publier depuis le 06/12).
5. **Allègements du § 4** : Statistiques 8 → 5 sections, Historique (1 action par ligne), Mon plan › Focus (replis). Pour le Planning, retirer « 5/5 DISPO » des blocs touche le rendu de la grille verrouillée : à trancher.
6. **Bien-être et manager** : laisser masqué ou donner une vue agrégée (sans détail individuel, revue Cyber).
7. **Onglet par défaut de Coaching selon le rôle** (coach → Joueurs, analyste → Scouting).
8. **Règle des rangées de puces** (§ 1.4) : 3 récents + « +N ▾ » avec recherche, « + Nouveau » dans le sélecteur, jamais de retour à la ligne.

**Phase 2** : rien n'est codé tant que ces points ne sont pas tranchés.

---

## 7. Réponses du 11/12 et exemples demandés

**Tranché le 11/12** (voir `DECISIONS.md`) :
- les 5 changements prioritaires sont validés, avec 2 corrections :
  - le bilan perd « Ce qui ne dépendait pas de moi » ;
  - **le Planning garde son pop-up de création**, colonne de l'équipe adverse comprise : le visuel n° 2 et le visuel `6-adversaire` (posé sur ce panneau) sont **caducs** ;
- « Mon coach » est la seule porte ;
- la sidebar passe à 18 entrées ;
- les **annonces sont supprimées** complètement ;
- le bien-être reste masqué au manager ;
- l'onglet par défaut de Coaching et le Rapport hebdo sont confiés à une autre session.

**Encore en attente : les décisions 5 (allègements) et 8 (rangées de puces).** Les exemples ci-dessous sont faits sur les vrais écrans du harness. Le « après » est obtenu en masquant ou en dupliquant des éléments dans la page, sans changer le code (script `.harness/_revueux1112shots.mjs`). Pour les puces, les données sont gonflées à 13 et 16 personnes afin de montrer le problème.

### 7.1 Allègements (décision 5)

**Statistiques, 8 → 5 sections**

![avant](revue-ux-10-12/apres/7-stats-avant.png)
![après](revue-ux-10-12/apres/7-stats-apres.png)

**Historique, une seule action par ligne, le reste dans « ⋯ »**

![avant](revue-ux-10-12/apres/7-historique-avant.png)
![après](revue-ux-10-12/apres/7-historique-apres.png)

**Mon plan › Focus, avec les replis**

![avant](revue-ux-10-12/apres/7-focus-avant.png)
![après](revue-ux-10-12/apres/7-focus-apres.png)

**Planning, sans « 5/5 DISPO » dans les blocs verts.** C'est la grille réelle ; seul ce texte est masqué, rien d'autre ne change.

![avant](revue-ux-10-12/apres/7-planning-avant.png)
![après](revue-ux-10-12/apres/7-planning-apres.png)

### 7.2 Règle des rangées de puces (décision 8), sur 2 endroits réels

**Management › Tâches › assignés.** Avec 16 membres, la liste des puces s'allonge. Avec la règle : une recherche, une seule ligne de 3 récents, puis la liste par groupe.

![avant](revue-ux-10-12/apres/8-taches-avant.png)
![après](revue-ux-10-12/apres/8-taches-apres.png)

**Coaching › Joueurs › barre du roster.** Avec 13 joueurs, la barre passe sur 2 lignes. Avec la règle : les 5 titulaires + « Subs et essais 8 ▾ ».

![avant](revue-ux-10-12/apres/8-roster-avant.png)
![après](revue-ux-10-12/apres/8-roster-apres.png)
