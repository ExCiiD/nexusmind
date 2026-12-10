# Audit avant la v2.0 beta (07/12/2026)

> Session **Audit** (`docs/TEAM_ROLES.md`) : relecture seulement, rien corrigé, rien commité.
> Base : dossier de travail au 07/12 (HEAD `9d6c933`, beta.42, + ~400 fichiers non commités).
> Captures : `docs/audits/v2-pre-release/` — `cendre-or/` et `latte/` (balayage de chaque écran et de ses onglets à
> 1024×768, 1440×900, 1920×1080, 482 captures), `flows/` (parcours de bout en bout, ~270 captures), `web/` (web app).
> Le harnais (port 5199) n'a pas de CSP et ses données sont fictives : les lignes marquées *(harnais)* sont des limites
> du harnais, pas des bugs de l'app.

## Synthèse

| Gravité | Nombre |
|---|---|
| **BLOQUANT** | 8 |
| **IMPORTANT** | 77 |
| **MINEUR** | 40 |

(Une ligne = un constat ; un même défaut vu à plusieurs tailles ou sur les deux palettes est regroupé sur une ligne, et
les lignes MINEUR regroupent souvent plusieurs petits défauts d'un même écran.)

Verdict : **la v2.0 beta ne part pas en l'état.** Les huit points bloquants sont listés en premier.
Note : les captures pèsent 163 Mo ; à exclure du commit ou à alléger avant.

## Vérifications automatiques

| Commande | Résultat |
|---|---|
| `npm run typecheck` | ✅ 0 erreur (4 tsconfig) |
| `npm run lint` | ❌ **EXIT 1** : 1 erreur `scripts/test-team-review-dismissals.mjs:88` (`GAME_G2` inutilisé) ; 3 avertissements `scripts/calibrate-tempo.ts:149` (×2), `src/pages/TeamLab/TeamMistakeLabPage.tsx:79` (dépendance `group` manquante) |
| `npm run check:i18n` | ✅ 9 893 clés, fr/en synchronisées |
| `npx vitest run` | ✅ 387 fichiers, **4 075 / 4 075** |
| PGlite (12 scripts depuis le 05/12) | ✅ tous verts, 793 contrôles, 0 échec : award-cards-any-member 84, task-requests-award-cards 107, team-mistake-lab 100, team-review-dismissals 98, tournaments-v2 62, group-live-awards 39, staff-xp-server 50, tournament-roster-purge 30, player-competitive-profile 47, scouting-purge 21, tournament-cards 58, wellbeing-planning-alerts 97 |
| `npm run web:build` | ✅ (avertissements : chunk > 500 ko ; `theme.ts` importé à la fois statiquement et dynamiquement). CSP `web/dist/_headers` : `i.ytimg.com` et `frame-src` YouTube présents |
| `npm run site:build` | ✅ mais le bouton de téléchargement pointe sur **beta.22** alors que `package.json` est en beta.42 (`site/src/release.mjs`) |
| `electron-vite build` (sans paquet) | ✅ renderer 2 722 ko (< 3 Mo) ; CSP de `out/renderer/index.html` : YouTube en `frame-src`, `i.ytimg.com` en `img-src` |

Production Supabase (lecture seule, `list_migrations`) : dernière migration appliquée `20261205135758 award_cards_any_member`.
**13 migrations non appliquées** : team_mistake_lab, team_review_dismissals, tournaments_v2, tournament_roster_purge (+ _on),
staff_xp_server, group_live_awards, wellbeing_planning_alerts (+ _on), tournament_cards, scouting_purge (+ _on), player_competitive_profile.

## BLOQUANT

| # | Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|---|
| B1 | Tournois › fenêtre du tournoi › « Éliminée en poule » | toutes | Le champ dit « Place finale · facultatif » mais Valider sans place n'envoie rien et n'affiche rien (`TournamentWindow.tsx:369`, `choice === 'out' && place`) : le tournoi reste en poule, impossible de le clore ainsi, donc pas de cartes | `flows/T22-hextech-eliminee.png` | BLOQUANT ✔ corrigé (sans place : clos « Éliminée en poule » (places après le bracket, `poolsOutPlace`), toast et remise des cartes) |
| B2 | Prod actuelle · cadres hebdo partagés | — | Un échec de `group_live_awards` / `submit_live_awards` (tables absentes en prod) passe par `noteError` qui coupe **tout** le partage pendant 1 h (`electron/main/cloud/weeklyAwardsShared.ts:30-36`, `:140`, `:161`), y compris `weekly_awards_roster`, `group_weekly_awards`, `submit_weekly_awards` déjà en prod. Lu à chaque ouverture du Lobby et à chaque sync de 30 min : les cadres redeviennent différents selon le PC, sans message (régression de la décision 04/12). **✔ corrigé (07/12)** : back-off par fonctionnalité (`roster`, `weeks`, `readings`, `live`) ; une fonction ou table absente (PGRST202/PGRST205/42883/42P01) = « pas encore déployé », silencieux, et seule cette fonctionnalité attend 1 h ; les autres erreurs sont signalées sans back-off. Test `tests/unit/weeklyAwardsSharedIo.test.ts` (3/3) | — (code) | ✔ corrigé |
| B3 | Prod actuelle · check-in Bien-être à 0 | toutes | L'app propose 0 (`WellbeingSection.tsx:112`, `SessionCheckinToast.tsx:85`, IPC `collab.ipc.ts:267`) mais la contrainte de prod est 1-5 (`20261113212035_e6_wellbeing.sql:19-21`) : refus 23514, toast « Une erreur est survenue… », check-in perdu. Desktop et web | `flows/M02c-checkin-zero.png` | BLOQUANT · **✔ corrigé** (07/12) : l'app ne propose 0 que si le serveur répond `wellbeing_scale` (créée par 20261207120000), sinon 1-5 ; si le serveur refuse quand même un 0 (23514), le check-in est réenregistré avec 1 et le joueur est prévenu, jamais perdu (`wellbeingCore.addCheckin`, `useWellbeingScaleMin`). Tests : unitaires + PGlite 100/100. Capture `flows/fixes/b3-checkin-server-1a5-*.png` |
| B4 | Paramètres › Comptes | 1024 | La 3e colonne « Compte Ascend » est posée à x = 1037, hors de la fenêtre et coupée (vérifié dans le DOM) : Se déconnecter, sauvegardes cloud, mot de passe, Supprimer mon compte inaccessibles | `cendre-or/settings-comptes-1024.png` | BLOQUANT · **✔ corrigé (07/12)** : colonnes explicites, une seule sous 1280 px, défilement dans le panneau ; tout est atteignable — `fixes/parametres/settings-comptes-1024.png` |
| B5 | Tableau de bord | 1440 | La carte RANG SOLOQ est trop courte : ses lignes (Saison 61 V · 52 D, « Émeraude I », pastilles de LP) débordent sous son bord, sur l'en-tête EMPREINTE ; la rangée du bas est coupée (« Continuer la session », « Je serai là » tranchés) ; la page défile de 50 px | `cendre-or/dashboard-1440.png`, `latte/dashboard-1440.png` | BLOQUANT · **✔ corrigé (07/12)** : carte Rang SoloQ jamais écrasée (faits à côté de l'emblème), légende de l'Empreinte à côté du radar dès 1280 ; plus de défilement à 1024 / 1440 / 1920 — `fixes/lead/dashboard-1440.png` |
| B6 | Planning avec alertes Bien-être + « Tu vas mieux ? » | 1024 / 1440 / 1920 | 3 bannières + la barre du bas (~230 px fixes) : à 1024 il ne reste du calendrier que la ligne des jours ; à 1440 il fait ~170 px, coupé à 19:00 ; à 1920 coupé à 02:00. La barre couvre aussi le tableau staff de Management (coupé à y = 638) | `flows/W01-planning-alertes-1024.png`, `-1440.png`, `-1920.png`, `flows/M01-management.png` | BLOQUANT · **✔ corrigé** (07/12) : une seule bannière de 36 px (« Bien-être · N alertes », l'alerte la plus urgente, « Voir » ouvre un popover avec les actions) ; « Tu vas mieux ? » devient un toast d'une ligne (44 px) dans le dock, masquable 2 h. Semaine entière (06:00–04:00) visible à 1024, 1440 et 1920, contrôles du calendrier inchangés, tableau staff non couvert. Captures `flows/fixes/b6-planning-*.png`, `b6-planning-popover-*.png`, `b6-management-*.png` |
| B7 | Palette (décision 06/12) | — | La palette « Obsidian & Molten Gold » n'existe pas : absente de `PALETTE_IDS` (`src/lib/themeV4.ts:86`), défaut toujours `cendre-or` (`src/lib/theme.ts:25`), #07080C / #0E1118 / #161C28 nulle part. Les commentaires de `game-controls.tsx:8` / `.css:2-3` disent le contraire | — (code) | BLOQUANT · **✔ corrigé (07/12)** : palette `obsidian` ajoutée en tête de `PALETTE_IDS`, défaut de `theme.ts` ; un choix explicite est gardé (clé `ascend_color_theme_chosen`), un ancien défaut jamais choisi passe à Obsidian ; commentaires corrigés ; tests — `fixes/lead/obsidian-planning-1440.png` |
| B8 | `npm run lint` | — | EXIT 1 (erreur `scripts/test-team-review-dismissals.mjs:88`) : critère FE-2 (P1) non respecté. **✔ corrigé (07/12)** : variable inutilisée retirée (l'insert de la partie de l'autre groupe est gardé, le test vérifie la même chose) ; `npm run lint` EXIT 0 (0 erreur, 3 avertissements dans `scripts/calibrate-tempo.ts` et `TeamMistakeLabPage.tsx`) ; PGlite 98/98 | — | ✔ corrigé |

## IMPORTANT

### Prod actuelle (migrations non appliquées) et données

| Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|
| Web app · Coaching › Joueurs | — | « Voir le profil » (`PlayersSection.tsx:193`, aussi `TeamSpaceSection`) mène à `/player/:id`, route absente de `web/src/main.tsx` → renvoi à l'accueil | — | IMPORTANT · **✔ corrigé (07/12)** : route `/player/:userId` ajoutée au web — `fixes/web/` |
| Profil joueur privé | 1440 | `/player/u-private` affiche « Profil privé » mais le bouton « Palmarès » (`PlayerProfilePage.tsx:48`) ouvre la fenêtre complète ; la confidentialité ne tient qu'à l'appel serveur — **à vérifier par Cyber** sur la vraie RPC | `flows/b-4-30-player-private-palmares.png` | IMPORTANT  · ✔ corrigé : profil privé → ni bouton « Palmarès », ni onglets ; état encadré (la RPC get_player_trophies refuse aussi) · `docs/audits/profil-joueur/4-profil-prive-1440.png` |
| Coaching › Rapport hebdo | toutes | Colonne Expériences : valeurs brutes « progressing », « acquired », « no_effect », défaut « in progress » en anglais (`WeeklyReportSection.tsx:282`) | `cendre-or/coaching--rapport-hebdo-1440.png`, `flows/b-2-07-tab-Rapport_hebdo.png` | IMPORTANT · **✔ corrigé (07/12)** : verdicts traduits — `fixes/coaching/coaching-reports-1920.png` |
| Import bracket (extension) | 1440 | La bannière présélectionne la ligue en cours « Ligue Nova · Div 2 » comme cible d'un autre bracket ; 2 clics y écrivent 8 équipes et 6 matchs ; pas de cible neutre ni « Nouveau tournoi » par défaut | `flows/B05-ext-demo-banner-1440.png` | IMPORTANT ✔ corrigé (aucune cible par défaut, « Choisir le tournoi… », Vérifier attend un choix) |
| Tournois › tournoi terminé | 1440 | S'ouvre en « Phase de poule · En cours » / « Planifier le premier match » (la place finale n'est pas lue) | `flows/T21-finished-open.png` | IMPORTANT ✔ corrigé (s’ouvre sur « Notre parcours » avec sa place ; Poule en lecture seule) |
| Tournois › élimination avec place | 1440 | `tournamentFinish` part, mais aucun message et « Remettre les cartes » ne s'ouvre pas (seule la clôture par « Notre parcours » l'ouvre) | `flows/T23-hextech-eliminee-place.png` | IMPORTANT · ✔ corrigé (cartes : la clôture par la poule ouvre « Remettre les cartes », fait avec B1 par Tournois v2 ; bouton et fenêtre seulement quand le serveur a les cartes) |
| Essais › « Voir sa fiche joueur » | 1440 | Ouvre la fiche de Kaito, pas celle de la candidate, sans le dire (en partie le mock) | `flows/M04f-voir-fiche.png` | IMPORTANT · **✔ corrigé (10/12)** : lien sur le compte du candidat ; sans compte : « Pas de fiche joueur » ; la fiche ne retombe plus sur un autre joueur (repli restant dans SessionsReviewPage, autre session) — `fixes/lobby-aide-latte/essais-fiche-sans-parties-1440.png` |
| Enregistrement déplacé | 1440 | « Fichier vidéo introuvable » propose de relier ou retirer mais n'affiche aucun bouton (`VideoReviewPlayer.tsx:1245`) ; « + Nouveau clip » reste proposé | `flows/b-1-02-rec-moved.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/record-moved-1920.png` |

### Défilement de page (interdit à 1024 / 1440 / 1920)

| Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|
| Tableau de bord | 1024 | Défile de 74 px ; « Tes dernières parties » et Empreinte coupés ; la bulle « Session lancée automatiquement » couvre la colonne | `cendre-or/dashboard-1024.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/dashboard-plan/dash-0-cendre-or-1024.png` |
| Tableau de bord › Bilan de la semaine | 1024 | Défile de 39 px, cartes coupées | `cendre-or/dashboard--bilan-de-la-semaine-1024.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/dashboard-plan/dash-4-cendre-or-1024.png` |
| Mon plan | 1024 | Défile de 31 px, dernière carte coupée | `cendre-or/plan-1024.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/dashboard-plan/plan-0-cendre-or-1024.png` |
| Mon plan › De ton coach | 1024 / 1440 | Défile de 635 / 41 px ; « Objectifs de ton coach » hors écran à 1024 | `cendre-or/plan--de-ton-coach-1024.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/dashboard-plan/plan-1-cendre-or-1440.png` |
| Enregistrements (liste) | toutes | Défile de 44 px avec 5 cartes | `cendre-or/record-1440.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/record-1440.png` |
| Revue d'une partie (`/review?gameId=`) | toutes | Défile de 26 à 150 px, barre d'onglets poussée hors du haut ; panneau Micro-review coupé sans bord bas ; à 1024 la barre de contrôle déborde (« Note » coupé) | `cendre-or/review--revue-1440.png`, `flows/b-6-review-g5-1024.png` | IMPORTANT · **✔ corrigé (07/12)** : hub et revue à la hauteur de la fenêtre, défilement interne ; panneau sous le lecteur sous 1280 px — `fixes/revue-management-planning/review-g5-1440.png` |
| Review externe YouTube | toutes | Défile de 429 / 130 / 112 px : « Ressenti et analyse » et « Enregistrer la review » sous la ligne de flottaison | `cendre-or/external-review-yt-1440.png` | IMPORTANT · **✔ corrigé (07/12)** : la page remplit la fenêtre : lecteur + note à gauche, onglets Notes / Analyse à droite, Enregistrer dans l'en-tête — `fixes/lead/external-review-yt-1440.png` |
| Réévaluation | 1024 / 1440 | Défile de 441 / 227 px ; Précédent / Suivant hors écran | `cendre-or/assessment-1440.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/stats-assessment/assessment-cendre-or-1440.png` |
| Profil › Personnaliser | 1440 | Défile de 474 (Bannière) / 288 / 239 px | `flows/b-4-12-personnaliser-Banni_re.png` | IMPORTANT  · ✔ corrigé : la page ne défile plus, l'éditeur défile dans son cadre (62 % de la colonne), les titres dessous · `docs/audits/profil-joueur/0b-personnaliser-banniere-{1024,1440,1920}.png` |
| Sessions d'équipe › À revoir | 1024 | Défile de 13 px ; « Pas un moment à revoir » sous le bord de la carte | `cendre-or/team-sessions--revoir-1024.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/session-teamsessions/team-sessions--revoir-cendre-or-1024.png` |
| Web app (toutes les pages) | 1024 / 1440 / 1920 | Défilement du document : Sessions d'équipe 585 / 563 / 383, Compte 1 285 / 969 / 703, Management 340 / 192 / 12, Coaching 478 / 38, Accueil 416 (1024), Stats 130 (1024) | `web/web-team-sessions-1440.png`, `web/web-management-1440.png` | IMPORTANT · **✔ corrigé (07/12)** : `WebLayout` comme `AppLayout` dès 768 px ; Compte en 4 onglets — `fixes/web/` |

### Chevauchements, débordements de cadre, contenu coupé

| Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|
| Web app · bulles d'annonces | 1440 | 3 bulles (« Bootcamp samedi », « Nouveau patch », « Tenue ») fixes en bas à droite couvrent ~¼ du contenu (colonnes Objectif / Alertes du tableau staff, panneau de session) | `web/web-management-1440.png` | IMPORTANT · **✔ corrigé (07/12)** : dock dans le flux sur le web ; annonces repliées en une ligne « Tout voir (N) » (desktop aussi) — `fixes/web/` |
| Planning (Calendrier) | 1024 | La semaine montre lun–sam, samedi coupé, dimanche absent (défilement horizontal sans repère) ; heures 06-13 écrasées | `cendre-or/planning-1024.png`, `flows/S-planning-1024.png` | IMPORTANT · **✔ corrigé (07/12)** : les 7 jours tiennent à 1024, heures lisibles ; contrôles du haut inchangés — `fixes/revue-management-planning/planning-1024.png` |
| Planning › Nouvel événement | 1024 | Annuler / Créer sous la ligne de flottaison du dialogue | `flows/S-planning-newevent-1024.png` | IMPORTANT · **✔ corrigé (07/12)** : en-tête et pied fixes, corps qui défile — `fixes/revue-management-planning/planning-newevent-1024.png` |
| Import bracket › vérification avec poules | 1440 | Le classement de la poule B passe sur le pied du dialogue (choix « Notre équipe » caché, déborde y 775→865) | `flows/B06-ext-demo-pools-review-1440.png` | IMPORTANT ✔ corrigé (pied du dialogue au-dessus (z-20), classement collant sous lui) |
| Carte « Nouvelle carte » (Palmarès) | 1440 | 4 coins dorés dessinés hors du cadre de la carte (règle « rien ne dépasse »), à confirmer si voulu | `flows/C03z-carte-nouvelle-zoom.png` | IMPORTANT · ✔ corrigé (cadres et versos convertis sans leur marge noire : les coins sont posés sur le cadre) |
| Management › Vue d'ensemble | 1024 | Tableau staff coupé au bord droit de la carte : Erreur dominante / Objectif / Alertes invisibles | `cendre-or/management-1024.png` | IMPORTANT · **✔ corrigé (07/12)** : 2 lignes par joueur sous 1060 px — `fixes/revue-management-planning/mgmt-overview-1024.png` |
| Historique | 1024 | Le tableau déborde à droite : Partager coupé, Fiche de session et suppression invisibles, actions des parties absentes, noms « Ex… » | `cendre-or/history-1024.png` | IMPORTANT · **✔ corrigé (10/12)** : tient à 1024 : timeline cachée sous 1280, actions en icônes, Partager / Fiche / suppression sur une 2e ligne — `fixes/historique-labos/history-1024.png` |
| Enregistrement › lecteur | 1024 | Rangée de filtres débordante (7e puce coupée, Mes notes / Micro-review / Auto absents) | `cendre-or/record-player-1024.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/record-player-1024.png` |
| Enregistrement › Clips | toutes | La liste des clips s'ouvre vers le haut par-dessus les contrôles de lecture | `cendre-or/record-player--clips-2-1440.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/record-player--clips-1440.png` |
| Enregistrement › Partager | toutes | Le panneau couvre la timeline et les contrôles, chevauche le bas du panneau latéral (1440) et la vidéo (1920) ; le curseur de la timeline dépasse à gauche ; moitié droite vide ; select « Équipe » natif | `cendre-or/record-player--partager-1440.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/record-player--share-1440.png` |
| Enregistrement YouTube › Clips / Partager | toutes | « Pas encore de clip » couvre le bas de la vidéo et est plus large qu'elle ; onglet Partager vide | `cendre-or/record-player-yt--clips-0-1440.png`, `…--partager-1440.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/record-player-yt-1440.png` |
| Session | 1440 | « Annuler la session » coupé en bas du rail droit | `cendre-or/session-1440.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/session-teamsessions/session-cendre-or-1440.png` |
| Session › Entre deux parties | 1024 | Contenu de 576 px, bande vide de 170 px à droite, « Importer depuis l'historique » coupé | `cendre-or/session--entre-deux-parties-1024.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/session-teamsessions/session-cendre-or-1024.png` |
| Coaching › Champion Pool | 1024 | « Changer ⌄ » chevauche le badge « Titulaire » | `cendre-or/coaching-1024.png` | IMPORTANT · **✔ corrigé (07/12)** : chevron seul sous 1280 px — `fixes/coaching/coaching-pool-1024.png` |
| Coaching (onglets) | 1024 | Les 7 onglets ne tiennent pas, sans repère (« Rapport hebdo » caché) | `cendre-or/coaching-1024.png` | IMPORTANT · **✔ corrigé (07/12)** : bord fondu + flèches ‹ › côté caché (SectionTabs partagé) — `fixes/coaching/coaching-pool-1024.png` |
| Coaching › Draft Sim | 1024 | Colonnes Bleu / Rouge trop étroites : libellés coupés, « + » sur les libellés, filtre « Mic » | `cendre-or/coaching--draft-sim-1024.png` | IMPORTANT · **✔ corrigé (07/12)** : pools dans un panneau sous 1280 px — `fixes/coaching/` |
| Coaching › Scouting | 1024 | « Scout tous (5) » dépasse le bord de la carte (x 1012 > 999) ; tableau coupé | `cendre-or/coaching--scouting-1024.png` | IMPORTANT · **✔ corrigé (07/12)** : actions qui passent à la ligne ; tableau fondu à droite — `fixes/coaching/coaching-scouting-1024.png` |
| Coaching › Suivi d'équipe | 1024 | 1re ligne de l'ordre du jour coupée et recouverte par « +3 autres éléments » | `cendre-or/coaching--suivi-quipe-1024.png` | IMPORTANT · **✔ corrigé (07/12)** : première ligne visible — `fixes/coaching/coaching-followup-1024.png` |
| Réévaluation | 1024 | Onglets de catégorie au-delà du bord droit (« Milieu / » coupé), sans flèche | `cendre-or/assessment-1024.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/stats-assessment/assessment-cendre-or-1024.png` |
| Profil › Scrims | 1024 | Tableau « Par rôle » : la colonne CS/min disparaît mais son en-tête reste, toutes les valeurs sont décalées d'une colonne | `cendre-or/profile--scrims-1024.png` | IMPORTANT  · ✔ corrigé : CS/min toujours affiché (en-tête et valeurs), plus de colonne masquée · `docs/audits/profil-joueur/2-mon-profil-scrims-1024.png` |
| Profil › Salle des trophées perso | 1024 | Légendes des cartes latérales superposées entre elles et au titre central | `cendre-or/profile--salle-des-troph-es-perso-1024.png` | IMPORTANT  · ✔ corrigé : légendes calculées pour ne jamais se toucher (celles des côtés s'effacent quand la place manque) · `docs/audits/profil-joueur/0d-salle-trophees-{1024,1440,1920}.png` |
| Paramètres › Confidentialité | 1024 | « Zone de danger » écrasée, description en colonne de 90 px | `cendre-or/settings-confidentialite-1024.png` | IMPORTANT · **✔ corrigé (07/12)** : zone de danger sur toute la largeur — `fixes/parametres/settings-confidentialite-1024.png` |
| Paramètres › Apparence | 1024 | Noms de thèmes coupés (« Catppuccin M… ») | `cendre-or/settings-apparence-1024.png` | IMPORTANT · **✔ corrigé (07/12)** : noms entiers (2 / 3 / 4 colonnes) — `fixes/parametres/settings-apparence-1024.png` |
| Mon plan (en-tête) | toutes | Sous-titre coupé par ellipse, même à 1920 | `cendre-or/plan-1920.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/dashboard-plan/plan-0-cendre-or-1920.png` |
| Revue (en-tête) | 1024 / 1440 | Ligne d'infos coupée (« vision 29 · 26:4… ») qui cache durée et objectif | `cendre-or/review--revue-1440.png` | IMPORTANT · **✔ corrigé (07/12)** : ligne d'infos sur sa propre rangée — `fixes/revue-management-planning/review-g5-1024.png` |
| Statistiques › Progression | 1024 | Libellés coupés (« Morts / par… », « Kill particip… ») | `cendre-or/stats--progression-1024.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/stats-assessment/stats-compare-cendre-or-1024.png` |
| Labo d'équipe › Par joueur | toutes | Valeurs et en-têtes coupés même à 1920 | `cendre-or/team-lab--par-joueur-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : en-têtes et erreur n°1 sur 2 lignes au lieu d'être coupés — `fixes/historique-labos/team-lab--par-joueur-1920.png` |
| Sessions d'équipe | 1024 | Troncatures partout ; Reviews et notes illisible | `cendre-or/team-sessions--reviews-et-notes-1024.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/session-teamsessions/team-sessions--reviews-et-notes-cendre-or-1024.png` |

### Vides et colonnes inégales

| Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|
| Tableau de bord | 1920 | ~150 px vides sous la rangée du bas ; Conseils du coach à moitié vide | `cendre-or/dashboard-1920.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/dashboard-plan/dash-0-cendre-or-1920.png` |
| Mon plan | 1920 | ~280 px vides | `cendre-or/plan-1920.png` | IMPORTANT · **✔ corrigé** (dès 1600 px les 3 onglets forment une seule vue en 3 colonnes : à valider) — `notes Chief › audit-v2-fixes/dashboard-plan/plan-0-cendre-or-1920.png` |
| Mon plan › De ton coach | 1440 / 1920 | Colonnes inégales, trou de 100 à 300 px | `cendre-or/plan--de-ton-coach-1920.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/dashboard-plan/plan-1-cendre-or-1440.png` |
| Mon plan › Historique des expériences | toutes | Contenu fini à y ≈ 395, 330 à 650 px vides | `cendre-or/plan--historique-des-exp-riences-1920.png` | IMPORTANT · **✔ corrigé** (historique joint à « Ce que l'app propose » dès 1280 px) — `notes Chief › audit-v2-fixes/dashboard-plan/plan-0-cendre-or-1920.png` |
| Session | 1440 / 1920 | Colonne gauche vide sur 330 / 500 px | `cendre-or/session-1920.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/session-teamsessions/session-cendre-or-1920.png` |
| Enregistrements (liste) | toutes | 250 à 650 px vides sous les cartes | `cendre-or/record-1920.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/record-1920.png` |
| Enregistrement YouTube | 1440 / 1920 | Colonne vide à droite de la vidéo (185 / 345 px) + 100-145 px sous les onglets | `cendre-or/record-player-yt-1440.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/record-player-yt-1920.png` |
| Revue | toutes | Colonne gauche : une carte courte, trou de 400 à 750 px à côté du panneau droit | `cendre-or/review--revue-1920.png` | IMPORTANT · **✔ corrigé (07/12)** : état vide pleine hauteur ; colonne pleine hauteur avec vidéo — `fixes/revue-management-planning/review-novideo-1440.png` |
| Statistiques › Ta semaine / Progression / Succès | 1440 / 1920 | Vides de 170 à 600 px sous les colonnes ; tableaux de hauteurs inégales ; badges orphelins | `cendre-or/stats-1920.png`, `…stats--progression-1920.png`, `…stats--succ-s-1920.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/stats-assessment/stats-semaine-cendre-or-1920.png` |
| Labo d'erreurs (Classement, Évolution) | 1440 / 1920 | Colonne gauche vide sur 240 à 420 px | `cendre-or/mistakes-1920.png`, `…mistakes--volution-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : courbe sous le classement, colonne gauche pleine — `fixes/historique-labos/mistakes-1920.png` |
| Labo d'équipe (tous les onglets) | 1440 / 1920 | Carte gauche vide sous le tableau / la courbe | `cendre-or/team-lab-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : courbe sous Classement / Par joueur, colonne pleine — `fixes/historique-labos/team-lab-1920.png` |
| Sessions d'équipe › Historique / Reviews et notes | 1440 / 1920 | Carte Sessions vide sur 255-435 px ; 3 colonnes vides à 70-85 % | `cendre-or/team-sessions--reviews-et-notes-1920.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/session-teamsessions/team-sessions--reviews-et-notes-cendre-or-1920.png` |
| Replays extérieurs | 1440 / 1920 | Lignes de « L'essentiel » espacées de 75 à 110 px | `cendre-or/external-1440.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/external-1920.png` |
| Lobby › Subs & essais | 1440 / 1920 | Moitié basse vide | `cendre-or/team-space--subs-essais-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : Subs / En essai / Staff en panneaux qui se partagent la hauteur, Essais en cours en colonne ; cartes intactes (à 1920 les panneaux restent peu remplis : 8 lignes de données) — `fixes/lobby-aide-latte/lobby-subs-essais-1920.png` |
| Management › Bien-être | 1440 / 1920 | 300-330 px vides | `cendre-or/management--bien-tre-1920.png` | IMPORTANT · **✔ corrigé (07/12)** : tuiles par joueur avec tendance, carte pleine hauteur — `fixes/revue-management-planning/mgmt-wellbeing-1920.png` |
| Coaching › Champion Pool / Draft Sim / Joueurs / Rapport hebdo | 1440 / 1920 | Colonnes inégales, trous de 300 à 400 px | `cendre-or/coaching-1920.png`, `…coaching--draft-sim-1920.png`, `…coaching--joueurs-1920.png`, `…coaching--rapport-hebdo-1920.png` | IMPORTANT · **✔ corrigé (07/12)** : Draft Sim et Rapport hebdo équilibrés ; Joueurs : « Assigner un objectif » s'ouvre dans le panneau des objectifs (plus de trou) — `fixes/lead/coaching-joueurs-1920.png` |
| Aide (tous les onglets) | toutes | Contenu fini vers y ≈ 430-490, le reste vide | `cendre-or/help-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : 3 onglets pleine hauteur (Découvrir, Fonctionnalités 4×2, Astuces & Raccourcis) — `fixes/lobby-aide-latte/aide-decouvrir-1440.png` |
| Profil (Mon profil, Tournois, Scrims, Salle des trophées perso) | 1440 / 1920 | Trous de 160 à 370 px ; panneau de détail à moitié vide | `cendre-or/profile-1920.png`, `…profile--scrims-1920.png` | IMPORTANT  · ✔ corrigé : Mon profil à la hauteur de l'écran (titres complets qui défilent, bloc « Compétition » sur grand écran), Tournois : les games du joueur dans le détail, Scrims : « Dernières games » sous le pool · `docs/audits/profil-joueur/0-mon-profil-1920.png`, `docs/audits/profil-joueur/1-mon-profil-tournois-1920.png`, `docs/audits/profil-joueur/2-mon-profil-scrims-1920.png` |
| Paramètres (toutes les sections) | 1440 / 1920 | Vides de 140 à 550 px sous les cartes ; colonnes inégales (Comptes, Apparence) | `cendre-or/settings-notifications-1920.png`, `…settings-enregistrement-1920.png` | IMPORTANT · **✔ corrigé (07/12)** : chaque section remplit le panneau, colonnes au même bas — `fixes/parametres/` |

### Contrôles génériques, textes, palette Latte

| Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|
| Tournois (setup, vérification, bannière, import) | toutes | Contrôles natifs ajoutés malgré la règle du 06/12 : `TournamentSetupDialog.tsx:245` (case), `:296` `:412` (select), `BracketReviewDialog.tsx:178` `:201`, `IncomingBracketBanner.tsx:70`, `TournamentImportField.tsx:140` `:170` `:174` | `flows/T02-setup-dialog.png` | IMPORTANT ✔ corrigé (`TournamentSelect` (ui/select), `DoneCheck` ; OrganizeGames, OpponentSelect, Bracket complet aussi) |
| Remise des cartes (choix du MVP) | toutes | Boutons radio natifs, sélection en bleu navigateur (`accent-[var(--brand)]` sans effet) | `flows/C01-award-dialog-1440.png` | IMPORTANT · ✔ corrigé (boutons radio de l’app, anneau or) |
| Cartes de tournoi (Palmarès, Salle des trophées du Lobby) | 1440 | Grille défilante sans flèches (3 col. / 7 col.), rangées coupées, texte de ~5 px ; la décision 04/12 demande 2 × 3 + flèches (la grille des cartes de récompense le fait) | `flows/b-3-07-palmares-tournament-cards.png`, `flows/b-3-12-lobby-trophies-tcards.png` | IMPORTANT · ✔ corrigé (pages de 2 rangées avec ‹ › et « Page n sur N », jamais de défilement ; Palmarès 2 × 3 ; vignettes réduites au nom, au titre et au sceau) |
| Statistiques › Progression | toutes | Selects natifs « Snapshot 1 · — » (date vide) + avertissement React « unique key » sur les `<option>` (`ProgressionTab`) | `cendre-or/stats--progression-1440.png` | IMPORTANT · **✔ corrigé** — `notes Chief › audit-v2-fixes/stats-assessment/stats-compare-cendre-or-1440.png` |
| Paramètres › Notifications | toutes | Heures calmes : champs d'heure natifs au format anglais « 11:30 PM » (à revérifier sous Electron avec un système en français) | `cendre-or/settings-notifications-1440.png` | IMPORTANT · **✔ corrigé (07/12)** : champ hh:mm tapé, 24 h — `fixes/parametres/settings-notifications-1440.png` |
| Latte · Tableau de bord (héros) | toutes | Le fondu blanc rend « DERNIÈRE PARTIE » et la ligne champion illisibles | `latte/dashboard-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : déjà corrigé dans DashboardPage.css (fondu en couleur de carte sur les palettes claires), vérifié — `fixes/lead/latte-dashboard-1440.png` |
| Latte · Planning › Tournois | toutes | Bannière du haut en boîte noire | `latte/planning--tournois-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : voile --surface et textes du thème sur palette claire — `fixes/lobby-aide-latte/latte-planning-tournois-1440.png` |
| Latte · Salles des trophées (profil, Lobby) | toutes | Libellés de place blancs / or pâle invisibles | `latte/profile--salle-des-troph-es-perso-1440.png`, `latte/team-space--salle-des-troph-es-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : libellés de place lisibles sur palette claire, palettes sombres inchangées — `fixes/lobby-aide-latte/latte-profil-trophees-1440.png` |
| Latte · Coaching › Draft Sim | toutes | Identifiants de slots invisibles, blocs sombres | `latte/coaching--draft-sim-1440.png` | IMPORTANT · **✔ corrigé (07/12)** : tokens du thème — `fixes/coaching/latte-coaching-draft-1440.png` |
| Latte · Profil (badge « Stratège ») | 1440 / 1920 | Gris foncé et vert foncé, contraste faible | `latte/profile-1440.png` | IMPORTANT  · ✔ corrigé : pastille sombre opaque, couleur du palier éclaircie · `docs/audits/profil-joueur/0c-mon-profil-latte-1440.png` |
| Latte · Paramètres › Qualité et capture | toutes | Badges « GPU » et conseil quasi invisibles | `latte/settings-enregistrement--qualit-et-capture-1440.png` | IMPORTANT · **✔ corrigé (07/12)** : tokens du thème — `fixes/parametres/settings-enregistrement-quality-latte-1440.png` |

## MINEUR

| Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|
| Prod actuelle · Tournois v2 | — | Sans la migration, nombre d'équipes, BO par phase et source d'import sont perdus ; un brouillon devient élimination directe à 8 avec rappel le lundi 10:00 (`tournamentsCore.ts:165-195`) ; erreur réseau de la sonde → charge v2 → INVALID (`:186`) | — | MINEUR |
| Prod actuelle · politique 0.5 dans l'app | — | `src/legal/privacy.fr.md:94`, `:96` promettent des purges (rosters 6 mois, scouting 1 mois) qui ne tourneront qu'après les migrations | — | MINEUR |
| Prod actuelle · « Pas un moment à revoir », « Remettre les cartes » | — | Boutons visibles, clic → « pas encore disponible / arrivent avec la prochaine mise à jour » | — | MINEUR · ✔ corrigé pour « Remettre les cartes » (bouton, fenêtre et onglet Cartes cachés tant que la migration n’est pas appliquée) ; « Pas un moment à revoir » : autre session |
| Prod actuelle · XP du staff | — | `console.warn` au démarrage et après chaque action serveur (`staffXp.ts:152`, `:180`) ; carte de niveau masquée sur le web | — | MINEUR |
| Prod actuelle · profil Tournois / Scrims | — | Message « arrivent avec la prochaine mise à jour du serveur » | — | MINEUR |
| Prod actuelle · Labo d'équipe | — | `teamLabPublish.ts:73-86` lit 90 jours de JSON de parties chaque heure avant l'échec de la RPC | — | MINEUR |
| Prod actuelle · aperçu du partage Bien-être | — | `WellbeingSharePreview.tsx:17-19` annonce des alertes au staff qui ne tournent pas encore | — | MINEUR |
| Management | — | `useManagementSignals.ts:58` calcule le signal « événement » (2 requêtes) qui n'est plus affiché nulle part | — | MINEUR · **✔ corrigé (07/12)** : calcul « événement » mort retiré |
| Planning (contrôles verrouillés) | toutes | Bouton « ? » de légende ajouté à la rangée des modes (`PlanningSection.tsx:513`, `:1095`) ; sous 1280 les modes perdent « (6h–5h) » ; rangée étendue au-dessus du panneau ; h2 en sr-only. Rien de retiré ni renommé | `cendre-or/planning-1440.png` | MINEUR |
| Planning | 1440 / 1920 | « Coupe Hexte… » coupé ; panneau droit 85 px plus court que la grille (1920) ; blocs « Repos » / « SoloQ » sans libellé ; pas de toast après création ; panneau Demandes en double cadre, Échap inopérant | `flows/01-planning-1440.png`, `flows/P11-demandes.png` | MINEUR · **✔ corrigé (07/12)** : titre sur 2 lignes ; Repos à la verticale ; toast après création ; Demandes en un cadre, Échap ferme. ✘ restent : panneau droit 85 px plus court (décision 07/12 : il prend la hauteur de son contenu, à trancher) ; bloc SoloQ d'1 h étroit = point + infobulle — `fixes/revue-management-planning/planning-tournoi-1440.png` |
| Planning › Nouvel événement › Scrim | 1440 | Noms du roster coupés (« Kait », « Nyr ») ; intitulé reste « Scrim » en type Tournoi ; match créé hors des dates du tournoi sans avertissement | `flows/02-newevent-dialog.png`, `flows/T11a-slot-tournoi-picked.png` | MINEUR · **✔ corrigé (07/12)** : noms entiers ; « Match de tournoi » en type Tournoi — `fixes/revue-management-planning/planning-newevent-tournoi-1440.png` |
| Tournois (setup / liste / fenêtre) | 1440 / 1920 | Texte winner/loser bracket affiché en élimination directe ; ligne « Bracket » sans BO sélectionné ; régulier accepté sur 1 jour ; « aucun match encore · Champion » ; lignes décoratives à points (règle « pas de courbes décoratives ») ; vides de 110-340 px | `flows/T05-odd-teams.png`, `flows/T01-tournois-tab.png` | MINEUR ✔ corrigé (texte du bracket selon le format, BO du bracket toujours affiché, régulier sur 1 jour refusé avec raison, « aucun match suivi » ; non touché : lignes à points du bandeau, image validée le 06/12 (« second Midjourney batch »), à trancher) |
| Import bracket | 1440 | « Notre équipe : aucune (bracket seul » coupé ; noms de tours en anglais recopiés du site | `flows/B06-ext-demo-review-1440.png` | MINEUR ✔ corrigé (sélecteur élargi ; noms de tours usuels traduits (Quarts, Demi-finale, Tour n, Semaine n, Grande finale)) |
| Tournois · Corriger | 1440 | 4 boutons radio natifs (contrôles déjà présents à HEAD : `OrganizeGamesDialog.tsx:132-149`, `TournamentFields.tsx:268`, `TournamentWindow.tsx:336` `:541`, `EventPopup.tsx:753`, `MatchDetailPanel.tsx:160`) | `flows/T13-corriger-editor.png` | MINEUR ✔ corrigé (Tournois : `ChoiceRail` et sélecteurs de l’app ; non touchés : `EventPopup.tsx:753`, `MatchDetailPanel.tsx:160` (Planning)) |
| Management › Tâches / Essais / Groupes | 1440 | Échéance au format « mm/dd/yyyy » ; menu d'assignation reste ouvert ; 10 appels d'évaluation pour un enregistrement, sans toast ; « Invité, sans compte Ascend » ambigu ; changement de rôle sans confirmation ; colonne « Tes groupes » coupée | `flows/M03a-taches.png`, `flows/M04e-essai-evalue.png`, `flows/M05a-groupes.png` | MINEUR · **✔ corrigé (07/12)** : DatePickerChip ; menu qui se ferme ; une écriture et un toast pour une grille ; libellé invité ; confirmation du rôle ; colonnes à défilement interne — `fixes/revue-management-planning/mgmt-groups-roleconfirm-1440.png` |
| Fiche joueur (radar) | 1440 | « LANING PHASE » chevauche « CS@15 » ; libellés coupés | `flows/M04f-voir-fiche.png` | MINEUR |
| Tableau de bord | 1024 / 1920 | Hauteur du héros variable selon l'onglet (la page saute) ; Ton objectif défile de 7 px | `cendre-or/dashboard--ton-objectif-1024.png` | MINEUR · **✔ corrigé** — `notes Chief › audit-v2-fixes/dashboard-plan/dash-1-cendre-or-1024.png` |
| Mon plan › De ton coach | toutes | Notes coupées en plein mot ; case native « À travailler » ; dates ISO « 2026-11-27 → 2026-12-27 » ; « Objectifs de ton coach » / « de mon coach » | `cendre-or/plan--de-ton-coach-1440.png` | MINEUR · **✔ corrigé** — `notes Chief › audit-v2-fixes/dashboard-plan/plan-1-latte-1440.png` |
| Session | toutes | Stats des lignes non alignées ; largeurs de boutons ; franglais « reviewée(s) », « 1W 2L » ; « Toutes reviewées (3/3) » contre « 3 reviewée(s) sur 4 » | `cendre-or/session-1440.png` | MINEUR · **✔ corrigé** — `notes Chief › audit-v2-fixes/session-teamsessions/session-cendre-or-1920.png` |
| Enregistrements | toutes | Titre « Record Hub », badge « W » ; « Supprimer » au survol sur le badge YT (non confirmé) ; record-keep : seule une carte « État indisponible » sans titre ni bouton *(état « fonction coupée » du harnais)* | `cendre-or/record-1440.png`, `cendre-or/record-keep-1440.png` | MINEUR · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/record-keep-1440.png` |
| Lecteur d'enregistrement | toutes | Barre Clips / Partager sans onglet actif ; panneau Repères vide sur 380-560 px ; « 0 KB » ; « Aucun marqueur » en rouge ; toast « Note marquée » sur la rangée Clips | `cendre-or/record-player--rep-res-2-1920.png`, `flows/b-1-05-kaisa-note-saved.png` | MINEUR · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/record-player--bookmarks-1920.png` |
| Revue | toutes | « External review » codé en anglais (`ReviewPage.tsx:438`, `:550`) ; « Laning phase analysis » ; contrôle segmenté qui passe à la ligne (1024) ou trop court (1920) ; listes de 1-2 lignes puis vide | `flows/b-1-07-kaisa-review-btn.png` | MINEUR · **✔ corrigé (07/12)** : traduit ; « Analyse de la laning phase » ; contrôle segmenté pleine largeur ; liste courte dépliée — `fixes/revue-management-planning/review-annotated-1440.png` |
| Historique | 1440 / 1920 | En-têtes décalés des données (K/D/A de 30-70 px) ; « Pire moment » coupé | `cendre-or/history-1440.png` | MINEUR · **✔ corrigé (10/12)** : K/D/A aligné ; « Pire moment » entier dès 1280 (raccourci + infobulle à 1024) — `fixes/historique-labos/history-1440.png` |
| Statistiques | toutes | `?tab=` inconnu → page vide sans onglet ; titre coupé « 44 » / « % de victoires » ; « Snapshot 1/2 » en anglais ; séparateurs décimaux mélangés ; « Level 10 » | `cendre-or/stats-success-1440.png`, `cendre-or/stats--succ-s-1440.png` | MINEUR · **✔ corrigé** — `notes Chief › audit-v2-fixes/stats-assessment/stats-bogus-cendre-or-1440.png` |
| Réévaluation | toutes | Curseur « Non évalué » à gauche (se lit comme 1), piste quasi invisible ; « jgler » ; police du titre différente | `cendre-or/assessment-1920.png` | MINEUR · **✔ corrigé** — `notes Chief › audit-v2-fixes/stats-assessment/assessment-cendre-or-1440.png` |
| Labo d'erreurs / Labo d'équipe | toutes | Séries de la courbe en gris proches ; 1024 : 290 px pour le contenu ; sous-titre coupé ; colonne d'heure sans largeur fixe | `cendre-or/mistakes--volution-1440.png` | MINEUR · **✔ corrigé (10/12)** : couleurs de données du thème ; ~400 px de contenu à 1024 ; sous-titre court ; colonne d'heure fixe — `fixes/historique-labos/mistakes-1024.png` |
| Sessions d'équipe | toutes | Identifiant brut « objective_setup » quand l'objectif est inconnu (desktop et web) | `cendre-or/team-sessions-1440.png`, `web/web-team-sessions-1440.png` | MINEUR · **✔ corrigé** — `notes Chief › audit-v2-fixes/session-teamsessions/team-sessions--reviews-et-notes-cendre-or-1920.png` |
| Replays extérieurs | 1024 / 1920 | Troncatures ; liste vide en bas ; la barre latérale surligne « Revue » sur une review externe | `cendre-or/external-1024.png` | MINEUR · **✔ corrigé** — `notes Chief › audit-v2-fixes/record-external/external-1024.png` |
| Lobby | toutes | 1920 : vides autour de la rangée de cartes ; Subs & essais : colonne des rôles décalée, « — déclare ce compte » ; pluriels « 1re(s) place(s) », compteurs 17 / 13 ; retourner une carte décale la rangée de ~13 px (à confirmer, cartes verrouillées) | `cendre-or/team-space-1920.png`, `flows/b-3-03-lobby-card-back.png` | MINEUR |
| Cartes de tournoi | 1440 | Carte mythique : bande claire verticale sur l'art au repos ; fenêtre de focus décalée | `flows/b-3-08-palmares-tcard-focus.png` | MINEUR · ✔ corrigé (le balayage de lumière reste sur le cadre ; le zoom s’ouvre en place dans le Palmarès, sans seconde fenêtre) |
| Coaching | toutes | Draft Sim « New draft », « Blue ban #1 », selects natifs ; Scouting : icônes du top 3 sous leurs pastilles, select natif ; Review VOD : texte du select sous le chevron ; dates ISO ; « par Ancien membre » | `cendre-or/coaching--draft-sim-1440.png` | MINEUR · **✔ corrigé (07/12)** : textes traduits, selects Radix, icônes du top 3, select VOD, dates ; « par Ancien membre » venait du mock — `fixes/coaching/` |
| Profil | toutes | « vs Le Blanc Le Blanc » (texte alternatif d'icône) ; KDA « 3 » vs « 3.00 », CS « 8 » vs « 7.8 » ; états vide / privé nus, en-tête 12 px plus court ; interrupteur « Profil public » seulement dans Salle des trophées perso, sans toast | `cendre-or/profile--scrims-1920.png`, `flows/b-4-10-profile-public-on.png` | MINEUR  · ✔ corrigé : nom de champion une seule fois, décimales fixes (3.00, 8.0), états vide / privé encadrés avec image, en-têtes de même hauteur (onglets à 104 px partout), « Profil public » dans l'en-tête de chaque onglet + toast à chaque changement · `docs/audits/profil-joueur/0e-profil-public-toast-1440.png`, `docs/audits/profil-joueur/4b-profil-vide-1440.png` |
| Paramètres | toutes | « recordings… relink », « Upload YouTube », logo Discord = lettre « D » ; « Couper par type » coché = actif (sens inversé) ; phrase UTC loin des Heures calmes ; 3e interrupteur caché à 1024 ; en-têtes décalés ; Apparence sans cadre | `cendre-or/settings-comptes-1440.png`, `cendre-or/settings-notifications-1440.png` | MINEUR · **✔ corrigé (07/12)** : textes FR, logo Discord, « Notifications reçues », phrase UTC sous Heures calmes, en-têtes alignés, Apparence encadrée — `fixes/parametres/` |
| Aide | toutes | Mention Riot en anglais ; « Raccourcis » sans raccourci ; « mark » ; colonnes en quinconce | `cendre-or/help-1440.png` | MINEUR · **✔ corrigé (10/12)** : mention Riot officielle + traduction ; 19 vrais raccourcis ; « N (Prise de note) » ; grille régulière — `fixes/lobby-aide-latte/aide-astuces-1440.png` |
| Dialogues natifs | 1440 | Dates « mm/dd/yyyy » dans la création de plan ; select « Groupe » natif dans Demander une review ; avertissement Radix « Missing Description » dans l'assistant de review externe | `flows/b-2-14…png`, `flows/b-1-16…png` | MINEUR · **✔ corrigé (07/12)** : select Groupe Radix (Demander une review) ; Missing Description de l'assistant de review externe corrigée ; dates mm/dd/yyyy du plan = Mon plan, autre session |
| Latte (reste) | toutes | Restes de la palette sombre : puces actives et soulignés or, boutons « Partager » gris qui semblent désactivés, dégradés noirs des vignettes, cases grises, boîte vidéo noire, bande de dispo grise, logo Ascend peu visible, curseurs des interrupteurs sombres, tuiles danger grises, badges de succès gris sur gris | `latte/stats-1440.png`, `latte/record-1440.png`, `latte/history-1440.png` | MINEUR |
| Cendre et or | toutes | Segments vides des barres de progression presque invisibles | `cendre-or/session--assistant-brief-de-session-1440.png` | MINEUR · **✔ corrigé** — `notes Chief › audit-v2-fixes/session-teamsessions/session--brief-cendre-or-1920.png` |
| Coque de l'app | 1024 / 1440 | Version tronquée « v0.2.0-beta.1… » (version fictive du harnais) ; titre « COMPTE » coupé dans la barre latérale à 1440 | toutes | MINEUR |
| Site | — | Bouton de téléchargement sur beta.22 | — | MINEUR |
| Web build | — | Chunk > 500 ko ; `theme.ts` importé en statique et en dynamique | — | MINEUR · **✔ corrigé (07/12)** : pages chargées à la demande, entrée 288 ko ; `appearance.ts` importe `theme.ts` en statique — `fixes/web/` |

## Ce qui marche

- **Tests** : typecheck, i18n, 4 075 tests unitaires, 12 scripts PGlite (793 contrôles), builds web, site et desktop ; CSP desktop et web à jour pour YouTube.
- **Prod actuelle** : aucune page ne plante sans les 13 migrations, aucun abonnement realtime vers une table nouvelle ; ~25 appels ont un repli propre (Labo d'équipe, lecture des suppressions, tournois en lecture et écriture héritée, cartes, alertes Bien-être, bot Discord).
- **Décisions tenues** : cartes du Lobby inchangées (diff vide sur PlayerCard et ses dépendances), bouton « Palmarès » au dos ; Management sans rangée de cartes, onglets soulignés, redirections `?tab=planning` / `?tab=tournaments` ; « Planning » dans la barre latérale ; Planning en deux onglets, colonne droite sans défilement ; Globale 6h–5h par défaut, « Journée » ; MVP sur les parties d'équipe seulement (420 exclue, ≥ 4 membres côté allié) ; un seul interrupteur « Profil public », désactivé par défaut ; lecteur YouTube et saisie m:ss sans boutons minute/seconde ; mode « Vidéo YouTube » des reviews externes ; « À qualifier » dans le panneau droit ; échelle Bien-être 0-5 en pastilles ; pas de donnée 2025 ; jargon LoL en anglais.
- **Parcours** (sans erreur de page ni clé i18n brute) : création d'événement, de scrim, dispos, Demander un événement (joueur, assistant), confirmer une demande ; tournoi one-shot avec ses seules dates, régulier à 7 équipes avec BO par phase, modification ; import collé et par l'extension (une ou plusieurs pages) avec l'écran de vérification ; remise des cartes, révélation, zoom recto / verso ; tâches, essais, évaluation, rôles ; check-in 0-5 ; alertes Bien-être (événement grisé, « Garder le scrim », « Tu vas mieux ? » Oui / Non) ; boîtes joueur à coin biseauté ; saut au timer, note avec N, Demander une review, « Pas un moment à revoir » avec Pourquoi et Annuler ; plan et objectifs ; Lobby (cadres, inclinaison avec l'aura collée, Palmarès 2 × 3 avec flèches et focus flouté) ; profil Tournois / Scrims, personnalisation ; préférences de notification conservées après rechargement.

## Limites de cette revue

- Le harnais ne sauvegarde rien : les créations ont été vérifiées par l'appel envoyé, pas par une liste mise à jour. Commentaires VOD, création de session VOD, saut YouTube et copie de la semaine précédente n'ont pas pu être testés *(harnais)*.
- Le harnais web n'a pas la route `/planning` : le Planning web n'a pas été capturé. La web app n'a été vue que sur la palette par défaut.
- Formats de date et d'heure natifs : à revérifier dans Electron avec un système en français.
- Pas de test sur l'app packagée ni sur un vrai client LoL.

---

## Contre-audit (10/12/2026)

> Session Audit, relecture indépendante après les corrections marquées « ✔ corrigé ». Rien corrigé, rien commité.
> Captures : `docs/audits/v2-pre-release/contre-audit/` — `obsidian/` et `latte/` (balayage de chaque écran et de ses
> onglets aux 3 tailles, 301 captures par palette, Stats collectives et Revue d'une partie ajoutées), `bloquants/`
> (les 8 BLOQUANT rejoués dans le harnais), `web/` (web app). Prod lue en lecture seule (`list_migrations` et un SELECT
> par la sous-session : `weekly_awards_rule_max()`, contraintes de `wellbeing_checkins`, colonnes de `tournaments`).

**Verdict : la v2.0 beta ne part pas tant que le nouveau BLOQUANT N1 n'est pas levé** (appliquer la migration
`20261206200000_group_live_awards` avant la sortie, ou garder `MVP_RULE_VERSION = 3` d'ici là). Les 8 BLOQUANT d'origine
tiennent. 69 des 77 IMPORTANT tiennent ou ne sont pas contredits ; 3 ne tiennent pas, 5 tiennent en partie ; 20 nouveaux
IMPORTANT (N2-N21), dont 3 régressions apportées par les corrections (N2, N3, N4), plus une 4e dans le Rapport hebdo.
Le reste des nouveaux constats vient surtout d'onglets que le balayage du 07/12 n'avait pas atteints (sous-onglets des
Statistiques, Stats collectives, Revue d'une partie) et de la prod actuelle.
Note : les captures du contre-audit pèsent 128 Mo de plus (291 Mo en tout) ; à exclure du commit ou à alléger.

### Vérifications automatiques (relancées)

| Commande | Résultat |
|---|---|
| `npm run typecheck` | ✅ 0 erreur |
| `npm run lint` | ✅ EXIT 0 : 0 erreur, 3 avertissements (`calibrate-tempo.ts:149` ×2, `TeamMistakeLabPage.tsx:81`) |
| `npm run check:i18n` | ✅ 10 008 clés |
| `npx vitest run` | ✅ 389 fichiers, 4 086 / 4 086 |
| PGlite (les **41** scripts `scripts/test-*.mjs`) | ⚠ 1 747 PASS, **2 FAIL** dans `test-realtime-shared-publication.mjs` (29/11) : sa liste exacte des tables publiées date d'avant des migrations déjà en prod (`calendar_event_guest_attendees`, `team_session_guest_attendance`, `calendar_event_requests`…) ; test périmé, pas une régression du lot. Les 12 scripts du 05-07/12 : verts |
| `npm run web:build` / `npm run site:build` | ✅ ; le site pointe toujours sur beta.22 |

### Les 8 BLOQUANT, rejoués dans le harnais

| # | Verdict | Preuve |
|---|---|---|
| B1 Éliminée en poule sans place | ✅ tient : « Clore le tournoi » envoie `tournamentFinish(t, 2, 512)`, toast « Tournoi terminé : Éliminée en poule », la remise des cartes s'ouvre (boutons radio stylés or) | `contre-audit/bloquants/B1-eliminee-validee-1440.png` |
| B2 Partage des cadres coupé par la course en direct | ✅ tient : indisponibilité par fonction (`weeklyAwardsShared.ts:19-46`), chaque appel passe la sienne. **Mais voir N1** | — (code) |
| B3 Check-in à 0 perdu | ✅ tient : nouvel essai avec 0 → 1 et message `zeroRaised` (`wellbeingCore.ts:21-32`) ; échelle 1-5 tant que `wellbeing_scale` manque (`getScaleMin`), desktop et web | `contre-audit/bloquants/B3-bienetre-1440.png` |
| B4 Compte Ascend hors fenêtre à 1024 | ✅ tient (la carte passe sous les autres, atteignable) ; mais rien n'indique qu'il faut défiler, voir N2 | `contre-audit/bloquants/B4-settings-comptes-1024.png` |
| B5 Tableau de bord 1440 | ✅ tient : rien ne déborde, pas de défilement de page aux 3 tailles | `contre-audit/bloquants/B5-dashboard-1440.png` |
| B6 Planning écrasé par les alertes Bien-être | ✅ tient : « Tu vas mieux ? » devient une barre de 44 px ; à 1024 les 7 jours et les heures 06:00 → 00:00 sont visibles | `contre-audit/bloquants/B6-planning-alertes-1024.png` |
| B7 Palette Obsidian & Molten Gold | ✅ tient : palette par défaut, jetons exacts de la décision (`themeV4.ts:95`, `theme.ts:26`) | `contre-audit/obsidian/` |
| B8 Lint | ✅ tient : EXIT 0 | — |

### Nouveau BLOQUANT

| # | Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|---|
| N1 | Prod actuelle · cadres hebdo partagés | — | Le lot passe `MVP_RULE_VERSION` de 3 à 4 (`src/lib/weeklyAwardsCore.ts:192`) alors que la prod n'accepte que la règle ≤ 3 (`private.weekly_awards_rule_max()` = 3, vérifié en prod ; `20261204120000_group_weekly_awards.sql:151`). Chaque `submit_weekly_awards` est refusé `BAD_RULE` (22023, pas un code « indisponible », donc relancé à chaque sync) et les semaines en règle 3 sont ignorées (`weeklyAwardsSharedCore.ts:149`) : MVP partagé, annonces Discord et cartes de cadre (déjà en prod) s'arrêtent, les cadres redeviennent différents selon le PC. Seule la migration non appliquée `20261206200000` relève le maximum à 4. Le défaut était déjà là le 07/12 : manqué par le premier audit | — (code + prod) | BLOQUANT ✔ corrigé (refusé « BAD_RULE », la semaine est calculée et partagée en règle 3 (`MVP_RULE_FALLBACK`, `mvpRule3Games`), règle 4 retentée 6 h plus tard ; le serveur remplace la semaine d'une règle plus ancienne ; tests `weeklyAwardsRuleFallback`, `weeklyAwardsGroup`) |

### IMPORTANT qui ne tiennent pas ou en partie

| Constat d'origine | Verdict | Ce qui reste | Capture | Gravité |
|---|---|---|---|---|
| Paramètres : vides de 140 à 550 px (1440 / 1920) | ❌ ne tient pas | Les cartes ont été étirées jusqu'en bas : le vide est maintenant dans le cadre, aussi grand (Vidéos 1920 : ~580 et ~650 px vides dans les cartes YouTube et Discord ; Notifications ~570 ; Général ~500 ; Comptes ~340-385) | `contre-audit/obsidian/settings-videos-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : plus d'étirement : cartes à la hauteur de leur contenu, colonnes équilibrées (Vidéos 292 / 288 px) ; les sections d'une carte finissent à mi-page sans cadre vide (contenu court) — `fixes/contre-audit/parametres-profil/settings-videos-1920.png` |
| Coaching › Champion Pool 1920 : colonnes inégales | ❌ ne tient pas | Capture identique à l'ancienne au pixel près ; colonne droite finie à y ≈ 686, vide de y ≈ 820 à 1020 | `contre-audit/obsidian/coaching-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : chaque bloc va à la colonne qui égalise les hauteurs : colonnes au même bas à ~10 px — `fixes/contre-audit/coaching-management/coaching-champion-pool-1920.png` |
| Coaching › Rapport hebdo : ~400 px vides | ❌ ne tient pas | Carte finie à y ≈ 643 (~200 px vides à 1440, ~380 à 1920) ; en plus les colonnes sont tassées à gauche, moitié droite du tableau vide (régression) | `contre-audit/obsidian/coaching--rapport-hebdo-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : colonnes du tableau sur toute la largeur, erreurs récurrentes dans tous les modes ; contenu court : la carte finit sans cadre vide — `fixes/contre-audit/coaching-management/coaching-rapport-hebdo-1920.png` |
| Lobby › Subs & essais : moitié basse vide | ◐ partiel | Le vide est passé dans les panneaux : « Essais en cours » ~700 px vides sous 2 lignes à 1920 | `contre-audit/obsidian/team-space--subs-essais-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : sections à leur hauteur en 2 colonnes équilibrées, plus de panneaux étirés ; cartes intactes — `fixes/contre-audit/coaching-management/lobby-subs-essais-1920.png` |
| Profil : vides (Tournois, Salle des trophées perso) | ◐ partiel | Mon profil et Scrims remplis ; liste des tournois vide sur ~320 px (1920), panneau d'identité de la Salle fini ~230 px avant le carrousel | `contre-audit/obsidian/profile--tournois-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : Tournois : lignes à leur hauteur, matchs de l'équipe dessous ; Salle : bloc « Par équipe », fin à ~70 px du carrousel au lieu de ~230 — `fixes/contre-audit/parametres-profil/profile-tournois-1920.png` |
| Statistiques › Progression 1024 : libellés coupés | ◐ partiel | « Part des dégâts aux monstr… » reste coupé | `contre-audit/obsidian/stats--progression-1024.png` | IMPORTANT · **✔ corrigé (10/12)** : libellé entier — `fixes/contre-audit/stats-revue-web/stats-progression-1024.png` |
| Mon plan 1024 : dernière carte coupée | ◐ partiel | Plus de défilement de page, mais « Aussi à surveiller » coupé net sans repère (voir N2) | `contre-audit/obsidian/plan-1024.png` | IMPORTANT · **✔ corrigé (10/12)** : la barre de défilement visible (N2) montre que la carte continue — `fixes/contre-audit/N2-plan-1024.png` |
| Web app : défilement de page | ◐ partiel | Réglé partout sauf à 1024 : Accueil 89 px, Stats d'équipe 154 px (le bas de « Qui porte l'équipe » est coupé). Bulles d'annonces : ✅ repliées en une barre | `contre-audit/web/web-team-stats-1024.png`, `contre-audit/web/web-management-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : Accueil et Stats d'équipe tiennent à 1024 — `fixes/contre-audit/stats-revue-web/web-team-stats-1024.png` |

Vérifiés dans le code et tenus (pas visibles dans le balayage) : route web `/player/:userId` (`web/src/main.tsx:70`) ; profil privé sans bouton Palmarès (`PlayerProfilePage.tsx:48`, `:65`) ; Rapport hebdo traduit ; fichier vidéo introuvable avec « Relier un fichier » (`RecordPlayerPage.tsx:702`) ; bannière d'import sans cible présélectionnée, « Nouveau tournoi » proposé (`IncomingBracketBanner.tsx:46`, `:73`) ; contrôles natifs du Tournoi retirés (reste un `<textarea>` pour le collage, normal) ; radios de la remise des cartes stylés. **Non revérifiés en parcours** : grille des cartes de tournoi (2 × 3 + flèches), fenêtre d'un tournoi terminé, chevauchement poule B dans la vérification d'import, Nouvel événement à 1024, coins dorés de la « Nouvelle carte », « Voir sa fiche joueur » d'un candidat.

### Nouveaux constats IMPORTANT

| # | Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|---|
| N2 | Toutes les zones à défilement interne (Paramètres, Mon plan, Session, Labo d'équipe, Compétences, Titres, listes « Tes dernières parties »…) | toutes | La barre de défilement est invisible en Obsidian : pouce de 6 px en `hextech.border-dim` (#1C2333) sur piste `hextech.black` (#07080C) (`src/index.css:235-251`). Le contenu paraît coupé net : à 1024 la carte « Compte Ascend » est sous la ligne de flottaison sans aucun repère, comme « Enregistrer les préférences » et les Heures calmes. Régression partielle : le défilement de page a été remplacé par un défilement interne qu'on ne voit pas | `contre-audit/obsidian/settings-comptes-1024.png`, `…/plan-1024.png`, `…/team-lab-1440.png` | IMPORTANT (régression) · **✔ corrigé (10/12)** : pouce en --text-low (Lc 60 sur chaque palette, claires comprises) sur piste discrète, 8 px, accent au survol ; sans flèches ; une rangée qui ne défile qu'à l'horizontale ne défile plus en vertical — `fixes/contre-audit/N2-scrollbar-settings-comptes-1024.png, fixes/contre-audit/N2-scrollbar-settings-comptes-latte-1024.png` |
| N3 | Paramètres › Apparence | 1440 / 1920 | Dernière rangée de thèmes, liste « Contrastes mesurés » et réglage Densité coupés par le bas de la nouvelle carte ; colonne gauche vide sur ~230 px à 1920 | `contre-audit/obsidian/settings-apparence-1440.png` | IMPORTANT (régression) · **✔ corrigé (10/12)** : plus rien coupé dans la carte ; dès 1536 aperçu 560 px et contrastes en 2 colonnes, colonnes au même bas — `fixes/contre-audit/parametres-profil/settings-apparence-1920.png` |
| N4 | Review externe YouTube | 1440 / 1920 | « Ressenti et analyse » est passé dans un onglet : le panneau Notes de timeline court sur toute la hauteur avec 3 notes, ~550 / ~750 px vides | `contre-audit/obsidian/external-review-yt-1920.png` | IMPORTANT (régression) · **✔ corrigé (10/12)** : plus d'onglets : les notes prennent leur hauteur (au plus la moitié, puis défilent), « Ressenti et analyse » (KPI + texte) prend le reste — `fixes/contre-audit/N4-external-review-yt-1920.png` |
| N5 | Profil › Ma carte | toutes | Une lueur verte sort du cadre de la carte (bande de ~150 px à 1024, et dans l'espace de 12 px avant « Chemin d'ascension » à 1440 / 1920) : règle « rien ne dépasse du cadre » | `contre-audit/obsidian/profile-1024.png`, `contre-audit/latte/profile-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : lueur extérieure remplacée par une bordure teintée et une lueur intérieure ; plus rien ne sort du cadre — `fixes/contre-audit/parametres-profil/profile-1024.png` |
| N6 | Statistiques › Champions | 1024 | Le tableau « Par rôle » déborde : « +210 g / −90 g » est dessiné sur la carte « Avec qui tu gagnes », dont la colonne « Écart avec… » est coupée (vérifié) | `contre-audit/obsidian/stats--champions-1024.png` | IMPORTANT · **✔ corrigé (10/12)** : le tableau « Par rôle » reste dans sa carte, plus rien ne déborde sur la voisine — `fixes/contre-audit/stats-revue-web/stats-champions-1024.png` |
| N7 | Revue d'une partie › À qualifier | toutes | Dernier repère de la courbe « ?! 25:00 » coupé au bord droit de la carte | `contre-audit/obsidian/review-game--qualifier-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : dernier repère « ?! 25:00 » dans la carte — `fixes/contre-audit/stats-revue-web/revue-qualifier-1920.png` |
| N8 | Statistiques › Moyennes / Profil / Compétences | 1024 / 1440 / 1920 | Moyennes 1024 : toutes les tuiles coupées (« Taux de vi… », « 6,8/4,… ») ; Profil 1440 : noms de champions coupés (« Lee Si », « Sejua ») ; Profil 1024 : bas de la carte radar coupé ; Compétences : « Identification de la condition de vic… » coupé même à 1920 | `contre-audit/obsidian/stats--moyennes-1024.png`, `…/stats--profil-1440.png`, `…/stats-progress--comp-tences-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : tuiles des Moyennes, noms du Profil, radar à 1024 et libellés des Compétences entiers — `fixes/contre-audit/stats-revue-web/stats-moyennes-1024.png` |
| N9 | Labo d'équipe (Classement, Par joueur) | 1440 | Tableau coupé en pleine ligne (« Back trop tard », « Oskr »), 2 lignes et la légende cachées, sans repère | `contre-audit/obsidian/team-lab-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : le tableau finit proprement : dernière ligne en fondu à côté de la barre de défilement (pas la place pour 8 lignes + légende + Évolution à 1440) — `fixes/contre-audit/stats-revue-web/team-lab-1440.png` |
| N10 | Statistiques › Habitudes et matchs / Tempo | 1440 / 1920 | Habitudes 1440 : ~100 px vides sous les cartes ; Tempo 1920 : ~200 px vides sous la liste | `contre-audit/obsidian/stats--habitudes-et-matchs-1440.png`, `…/stats--tempo-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : Habitudes : liste d'au moins 3 parties au lieu du vide ; Tempo : 10 mesures sur deux colonnes dès 1536 (fin ~80 px avant le cadre, contenu court) — `fixes/contre-audit/stats-revue-web/stats-tempo-1920.png` |
| N11 | Statistiques › Tempo / Labo d'erreurs | toutes | Titre « TEMPO CALCULATOR » en anglais ; tag « Caught out alone » (peut venir du mock) | `contre-audit/obsidian/stats--tempo-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : titre traduit ; « Caught out alone » était un vrai tag affiché brut : « Pris seul » — `fixes/contre-audit/stats-revue-web/stats-tempo-1440.png` |
| N12 | Planning › Calendrier › Détail | 1440 / 1920 | État vide fini à y ≈ 432 : ~390 / ~570 px vides à côté de la grille | `contre-audit/obsidian/planning--d-tail-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : l'onglet Détail liste les événements de la semaine ; grille et commandes inchangées — `fixes/contre-audit/coaching-management/planning-detail-1920.png` |
| N13 | Management › Tâches | 1440 / 1920 | ~160 / ~340 px vides sous la carte | `contre-audit/obsidian/management--t-ches-1920.png` | IMPORTANT · **✔ corrigé (10/12)** : pas changé : 5 tâches, contenu court, la page finit à y ≈ 680 sans cadre vide — `fixes/contre-audit/coaching-management/management-taches-1920.png` |
| N14 | Management › Essais | 1024 | Bandeau de stats : « 4,0 / 3,3… » coupé, « 61 % » sur deux lignes, sous-onglet « Sessions d'équipe » sur deux lignes | `contre-audit/obsidian/management--essais-1024.png` | IMPORTANT · **✔ corrigé (10/12)** : bandeau de stats et sous-onglet tiennent sur une ligne à 1024 — `fixes/contre-audit/coaching-management/management-essais-1024.png` |
| N15 | Latte · Management › Groupes | toutes | Noms blancs détourés sur la bannière lavande des cartes staff sans splash ; « (toi) » illisible | `contre-audit/latte/management--groupes-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : noms et « (toi) » lisibles en Latte, palettes sombres inchangées — `fixes/contre-audit/coaching-management/latte-management-groupes-1440.png` |
| N16 | Latte · Coaching › Champion Pool | toutes | Titres de palier « main » / « flex » / « new » pâles, presque illisibles (déjà le cas avant) | `contre-audit/latte/coaching-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : titres de palier lisibles en Latte — `fixes/contre-audit/coaching-management/latte-coaching-champion-pool-1440.png` |
| N17 | Latte · Progression › Compétences | toutes | Barres olive-brun boueux sur tout l'écran, à côté de l'accent violet | `contre-audit/latte/stats-progress--comp-tences-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : barres aux couleurs de données de la palette — `fixes/contre-audit/stats-revue-web/latte-stats-competences-1440.png` |
| N18 | Prod actuelle · Palmarès | — | Un tournoi clos « Éliminée en poule » sans `team_count` (colonne absente en prod) s'enregistre 2–512 : le Palmarès affiche « Top 2+ » et le trie devant les 3es places (`rewardCard.ts:45-48`, `:93-94`, `bracketCore.ts:257`) ; il peut devenir la carte centrale du carrousel | — (code) | IMPORTANT ✔ corrigé (place ouverte lue « Éliminée en poule », triée après toutes les places, jamais podium ni meilleure place ; sans `team_count` la place part de `bracket_size` + 1) |
| N19 | Prod actuelle · Tournois v2 | — | Nombre d'équipes, BO par phase et source d'import perdus sans message ; chaque ligue reste marquée « à compléter : équipes » pour toujours (`tournamentView.ts:78-85`) | — (code) | IMPORTANT ✔ corrigé (le paramétrage dit que le serveur n'a pas encore la mise à jour, et l'enregistrement nomme ce qui n'est pas gardé ; une ligue n'est plus « à compléter : équipes » sans v2 (`tournamentsServerV2`)) |
| N20 | Prod actuelle · XP du staff | — | Les 88 actions « serveur » ne rapportent aucune XP, sans message ; `console.warn` après chaque action | — (code) | IMPORTANT ✔ corrigé (serveur sans XP du staff : dit une fois par session (« arrive avec la prochaine mise à jour du serveur »), plus d'avertissement après chaque action, reprise une heure plus tard ; desktop et web) |
| N21 | Site (si déployé avec la politique complète) | — | `site/src/legal/confidentialite.html:97-98` annonce des purges (6 mois, 1 mois) qui ne tournent pas avant les migrations | — | IMPORTANT |
| N22 | Revue (hub) / Lobby | — | Stats collectives desktop et Revue d'une partie n'avaient pas été balayées le 07/12 : rien de grave en plus de N2 et N7 | `contre-audit/obsidian/team-stats-1440.png` | (pour mémoire) |

### Nouveaux constats MINEUR (regroupés)

| Écran / flux | Problème | Capture | Gravité |
|---|---|---|---|
| Coque (Obsidian) | Élément actif de la barre latérale sur fond or-brun opaque, contraste or sur brun faible ; nav coupée en bas à 1024 / 1440 sans repère (déjà avant) | `contre-audit/obsidian/session-1440.png` | MINEUR |
| Latte (partout) | Restes or / olive face à l'accent violet : soulignés d'onglets, barres de Bien-être, Tâches, perf staff, WR, courbe KPI, puces actives des Statistiques ; « Partager » gris qui semble désactivé ; cases à cocher grises des Enregistrements ; logo pâle | `contre-audit/latte/plan-1024.png`, `…/management--t-ches-1920.png` | MINEUR |
| Revue / Sessions d'équipe / Replays extérieurs | Hub : 1-2 lignes puis vide ; À qualifier 1440 : « Non validé » qui passe à la ligne ; Notes marquées : grand cadre vide ; bande de repères vide de 60-70 px ; Historique d'équipe 1024 a perdu « Tout sélectionner » et les pastilles V / D (régression mineure) ; arc de la minimap sur son libellé ; L'essentiel encore espacé à 1920 | `contre-audit/obsidian/review-game--scores-et-notes-1920.png`, `…/team-sessions-1024.png` | MINEUR |
| Lobby › Salle des trophées | Étiquettes N°4 / N°5 disparues sous les cadres extérieurs (régression ?) ; pluriels « 1re(s) place(s) » ; compteurs 17 / 13 ; dernière ligne coupée | `contre-audit/obsidian/team-space--salle-des-troph-es-1440.png` | MINEUR |
| Statistiques | Texte des graphiques qui grossit avec la fenêtre (20-22 px) et points étirés ; selects d'allure native (« Patch : tous », filtres du Labo) et cases natives du Tempo ; légende « Snapshot » du radar ; « Patterns détectés » sur fond brun en Obsidian | `contre-audit/obsidian/stats--ce-qui-te-fait-gagner-1920.png` | MINEUR · **✔ corrigé (10/12)** : texte des graphiques à taille fixe, contrôles partagés au lieu des selects / cases natifs, « Référence (40 parties) », « Patterns détectés » aux jetons du thème — `fixes/contre-audit/stats-revue-web/stats-gagner-1920.png` |
| Paramètres | Cases natives « Supprimer après » / « Limiter à » (invisibles en Latte) ; « Jungle » sélectionné en bleu ; cartes d'encodeur serrées ; lien « Désactiver les heures calmes » sans style | `contre-audit/obsidian/settings-enregistrement--fichiers-et-son-1440.png` | MINEUR · **✔ corrigé (10/12)** : ToggleChip (visibles en Latte) ; rôle choisi en accent ; encodeurs 2 × 2 ; « Désactiver les heures calmes » en bouton — `fixes/contre-audit/parametres-profil/latte-settings-enr-fichiers-1440.png` |
| Profil | Sous-titre coupé et état « Fermé » de l'interrupteur caché à 1024 ; colonnes inégales ; dernière ligne de Titres coupée ; icône LeBlanc manquante | `contre-audit/obsidian/profile-1024.png` | MINEUR · **✔ corrigé (10/12)** : sous-titre sous le titre sous 1280, « Fermé » visible, colonnes à ~20 px près, bas de Titres en fondu ; icône LeBlanc = id faux du mock — `fixes/contre-audit/parametres-profil/profile-1024.png` |
| Coaching / Management / Aide | Draft Sim 1024 : aide B1 coupée ; Scouting : chiffres collés « 57% 11254% 46 » ; « Vision: acquis » sans espace ; Essais / Groupes 1920 : 220-250 px vides ; Aide : hauteur remplie en étirant (cartes vides de 200 px) ; Review VOD : panneau de commentaires vide ; puces « Top » pour tout le roster (mock ?) | `contre-audit/obsidian/coaching--scouting-1440.png`, `…/help--fonctionnalit-s-1920.png` | MINEUR · **✔ corrigé (10/12)** : aide B1 raccourcie, chiffres du Scouting séparés, « Vision : acquis », Review VOD avec un vrai état vide ; Essais / Groupes 1920 : contenu court, sans cadre vide — `fixes/contre-audit/coaching-management/coaching-scouting-1440.png` |
| Tableau de bord / Session / Enregistrements | Étiquettes du radar Empreinte à ~5-7 px ; cartes d'onglet étirées (80-100 px vides) ; Bilan en cours 1 V · 2 D contre 4 parties ; boutons Terminer / Annuler inégaux ; dessin de courbe décoratif sur les états vides (règle « pas de courbes décoratives ») | `contre-audit/obsidian/dashboard-1440.png`, `…/record-keep-1440.png` | MINEUR |
| PGlite | `test-realtime-shared-publication.mjs` périmé (2 FAIL) | `scratchpad` (log) | MINEUR ✔ corrigé (liste « avant » lue après le rejeu, plus les tables partagées ; les 41 scripts : 1 749 PASS, 0 FAIL) |

### Ce qui tient

- Plus aucun défilement de page ni défilement horizontal sur les 602 états du desktop (2 palettes × 3 tailles), aucune frontière d'erreur, aucune clé i18n brute.
- Les 8 BLOQUANT d'origine, et la grande majorité des IMPORTANT : Tableau de bord, Mon plan (sauf repère), Session, Enregistrements (Clips et Partager dans le panneau latéral), Revue d'une partie, Historique 1024, Planning 1024 (7 jours), Management 1024, Coaching 1024 (onglets avec flèches, Draft Sim, Scouting, Suivi), Réévaluation, Labos, Statistiques (Ta semaine, Succès, sélecteurs « Bilan »), Paramètres 1024 (Confidentialité, Apparence, Notifications en 24 h), Profil (Scrims, Salle à 1024, Latte), Latte (héros, Tournois, Draft Sim, salles des trophées, badge, GPU).
- Calendrier du Planning verrouillé : toutes les commandes du haut présentes, à la même place, mêmes libellés ; grille intacte. Cartes du Lobby inchangées (identiques au pixel près hors palette), aura collée.
- Fallbacks de prod confirmés : Labo d'équipe, suppressions À revoir, cartes de tournoi, profil compétitif, alertes Bien-être, course en direct (seule la fonction `live` se coupe).

---

## Vérification finale (10/12/2026, après la 2e série de corrections)

> Session Audit, relecture seulement, rien corrigé ni commité. Captures : `docs/audits/v2-pre-release/final/` —
> `obsidian/` et `latte/` (307 états par palette), `bloquants/`, `web/`, `scrollbars/`.
> **Correction de méthode :** Chromium sans affichage (`headless`) masque les barres de défilement par défaut. Les
> balayages du 07/12, du contre-audit et de `final/obsidian|latte` n'en montrent donc **aucune**. Le dossier
> `final/scrollbars/` est capturé sans ce masquage. La cause de N2 (pouce #1C2333 sur #07080C) était réelle, mais les
> captures du contre-audit l'exagéraient ; les constats « coupé sans repère » ci-dessous sont jugés avec les barres visibles.

**Verdict : plus aucun BLOQUANT ; la v2.0 beta peut partir côté fonctionnement et données. Il reste 7 IMPORTANT
d'écran (vides à 1920, un chevauchement, des en-têtes coupés) contraires aux règles d'écran de l'utilisateur :
à corriger, ou à faire accepter par l'utilisateur (« contenu court ») avant la sortie.**

### Vérifications automatiques

| Commande | Résultat |
|---|---|
| typecheck / lint / i18n | ✅ 0 erreur ; lint 0 erreur, 3 avertissements ; 10 020 clés |
| `npx vitest run` | ✅ 391 fichiers, 4 096 / 4 096 |
| PGlite (41 scripts) | ⚠ 1 749 PASS, 0 FAIL, mais `test-realtime-shared-publication.mjs` (réécrit) s'arrête après 26 contrôles sur une erreur de sa mise en place (`update group_members set role = 'coach'` → `FORBIDDEN`) : EXIT 1. Test, pas l'app |
| web / site build | ✅ ; site toujours sur beta.22 |
| Balayage (614 états, 2 palettes × 3 tailles) | ✅ 0 défilement de page, 0 défilement horizontal, 0 frontière d'erreur, 0 clé brute, 0 erreur console |
| Web app (10 pages × 3 tailles) | ✅ plus aucun défilement de page ; bulles d'annonces repliées |

### N1 contre le schéma de production

Prod relue en lecture seule (`list_migrations`) : inchangée, dernière migration `20261205135758`. Je n'ai rien écrit en
production. Le test a tourné sur une base PGlite reconstruite avec **exactement** les migrations de prod
(script `scratchpad/contre/n1-prodlike.mjs`) :

| Contrôle | Résultat |
|---|---|
| `weekly_awards_rule_max()` = 3 | ✅ |
| `submit_weekly_awards` en règle 4 → refus `BAD_RULE`, reconnu par `isBadRule` | ✅ |
| Même semaine renvoyée en règle 3 → acceptée, stockée en règle 3 | ✅ |
| Un 2e membre envoie et lit la même semaine : même MVP ; lecture permise par la RLS | ✅ |

Côté app (`weeklyAwardsShared.ts:121-138`, `weeklyAwards.ts:534-553`) : refus → règle 3 pendant 6 h, la semaine est
renvoyée tout de suite, la lecture accepte la règle 4 puis la 3. Test unitaire `tests/unit/weeklyAwardsRuleFallback.test.ts`.
**N1 tient.** Tiennent aussi : N18 (« Éliminée en poule », triée en dernier, `rewardCard.ts:47`, `:95`), N19
(`tournamentView.ts` `serverV2`), N20 (message unique, plus d'avertissement à chaque action). Les 8 BLOQUANT
d'origine, rejoués dans `final/bloquants/`, tiennent toujours.

### Lignes du contre-audit

| Ligne | Verdict | Preuve | Reste |
|---|---|---|---|
| N2 barres de défilement | ✅ tient : barre de 8 px visible sur toutes les zones internes et la barre latérale, Obsidian et Latte | `final/scrollbars/settings-comptes-obsidian-1024.png`, `…/plan-latte-1024.png` | — |
| N3 Apparence | ✅ tient à 1920 ; à 1440 la liste continue sous une barre visible | `final/obsidian/settings-apparence-1440.png` | MINEUR |
| N4, N5, N6, N7, N8, N9, N11, N14, N15, N16, N17 | ✅ tiennent | `final/obsidian/external-review-yt-1920.png`, `…/profile-1024.png`, `…/stats--champions-1024.png`, `…/review-game--qualifier-1920.png`, `…/stats--moyennes-1024.png`, `…/team-lab-1440.png`, `…/stats--tempo-1440.png`, `…/management--essais-1024.png`, `latte/management--groupes-1440.png`, `latte/coaching-1440.png`, `latte/stats-progress--comp-tences-1440.png` | — |
| Coaching › Champion Pool 1920 | ✅ colonnes égales (~270 px de fond sous l'aide du bas) | `final/obsidian/coaching-1920.png` | MINEUR |
| Statistiques › Progression 1024 | ✅ | `final/obsidian/stats--progression-1024.png` | — |
| Mon plan 1024, Profil, Lobby › Subs & essais | ◐ : défilement interne visible ; restent des vides de 135 px (Profil › Tournois 1440) à 300-530 px (Subs & essais, moitié basse) | `final/obsidian/team-space--subs-essais-1920.png` | MINEUR |
| N10 Habitudes / Tempo | ◐ : Tempo tient ; à 1440 « Tes dernières parties » ne montre que son en-tête au-dessus de la ligne de flottaison (défilement visible) | `final/scrollbars/habitudes-obsidian-1440.png` | MINEUR |
| Paramètres : vides | ◐ : plus de cadres vides, mais 370-620 px de fond sous les cartes à 1920 (« contenu court ») | `final/obsidian/settings-videos-1920.png` | IMPORTANT |
| Coaching › Rapport hebdo | ◐ : tableau pleine largeur ; ~290 px vides à 1920 | `final/obsidian/coaching--rapport-hebdo-1920.png` | MINEUR |
| N12 Planning › Détail | ◐ : liste des événements de la semaine, mais panneau fini à y ≈ 603 contre une grille à ≈ 1003 (1920) | `final/obsidian/planning--d-tail-1920.png` | IMPORTANT |
| N13 Management › Tâches | ❌ inchangé (« contenu court ») : ~360 px vides à 1920 | `final/obsidian/management--t-ches-1920.png` | IMPORTANT |
| MINEUR Statistiques, Paramètres, Profil | ✅ | — | — |
| MINEUR Coque, Latte (restes or / olive), Tableau de bord / Session / Enregistrements, Lobby › Salle des trophées, Revue (hub, Notes marquées, bande de repères), Sessions d'équipe (V / D à 1024, arc de minimap), Aide (cartes étirées) | ❌ non traités (inchangés au pixel près) | `final/obsidian/session-1440.png`, `final/latte/dashboard-1920.png`, `final/obsidian/team-space--salle-des-troph-es-1440.png` | MINEUR · **◐ (10/12)** : Coque ✔ (élément actif lisible en sombre, ~8,7:1, `fixes/final/screens/coque-sidebar-obsidian-1440.png`) ; restes Latte non traités |

### IMPORTANT restants (7)

| # | Écran | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|---|
| F1 | Coaching › Rapport hebdo | 1024 | En-têtes coupés « Winr… », « Revie… », « Objec… » (entiers au contre-audit) | `final/scrollbars/rapport-hebdo-obsidian-1024.png` | IMPORTANT (régression) · **✔ corrigé (10/12)** : colonnes de chiffres à largeur fixe : en-têtes entiers à 1024, sans défilement horizontal — `fixes/final/screens/F1-rapport-hebdo-1024.png` |
| F2 | Lecteur d'enregistrement | 1024 | Deux puces de la timeline se chevauchent vers 23 min (« ⚔ 2 » sous la suivante) ; déjà là avant, jamais signalé | `final/obsidian/record-player-1024.png` | IMPORTANT · **✔ corrigé (10/12)** : deux puces voisines fusionnent dès qu'elles se toucheraient (`groupMarkers`, `src/lib/playerLayers.ts` + test) : 0 chevauchement aux 3 tailles — `fixes/final/screens/F2-record-player-1024.png` |
| F3 | Latte · Coaching › Champion Pool (Jungle…) | toutes | Badge « À la main » jaune pâle sur gris illisible ; « New · 12 p en 9 j » très pâle | `final/latte/coaching--jungle-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : badges aux couleurs de palier sur palette claire, sombres inchangés — `fixes/final/screens/F3-latte-pool-jungle-1440.png` |
| F4 | Planning › Détail | 1440 / 1920 | Trou de ~200 / ~400 px sous le panneau, à côté de la grille | `final/obsidian/planning--d-tail-1920.png` | IMPORTANT · **✔ corrigé (11/12)** : Détail sans événement choisi : événements de la semaine, créneaux communs encore libres (+ Scrim), semaine prochaine ; panneau à la hauteur de la grille au plus, défilement interne ; grille, commandes et lignes staff (Accès) intactes. Reste 73 px à 1920 — `fixes/final/space/planning-detail-1920.png` |
| F5 | Management › Tâches | 1440 / 1920 | ~180 / ~360 px vides | `final/obsidian/management--t-ches-1920.png` | IMPORTANT · **✔ corrigé (11/12)** : 2 colonnes dès 1280 : tâches ouvertes ; « Charge par membre » + tâches faites. Reste 31 px à 1920 — `fixes/final/space/management-taches-1920.png` |
| F6 | Paramètres (Vidéos, Notifications, Général, Confidentialité, Comptes) | 1920 | 370-620 px de fond sous les cartes | `final/obsidian/settings-videos-1920.png` | IMPORTANT · **✔ corrigé (11/12)** : sections regroupées (Qualité dans Général, Fichiers et son dans « Vidéos, fichiers et son », types de notifications en 4 groupes + « Reçues récemment », « Ce que tes groupes voient » dans Confidentialité, formulaire « Lier un compte » ouvert). Restes à 1920 : Notifications et Confidentialité 0, Vidéos 72, Enregistrement 95, Comptes 140 px — `fixes/final/space/settings-comptes-1920.png` ; puis Comptes, Enregistrement et Vidéos : à ≥ 1536 × 960 les colonnes et les cartes vont jusqu'au bas du panneau, la hauteur en plus répartie entre les rangées de chaque carte (`SettingsSpread.css`) — 0 px à 1920 sur les 3 onglets, 1440 et 1024 inchangés — `fixes/final/space2/settings-comptes-1920.png` |
| F7 | Labo d'erreurs | 1920 | « Travailler cette erreur » coupé par le bas du panneau droit (34 px plus bas, défilement visible) | `final/scrollbars/mistakes-obsidian-1920.png` | IMPORTANT → MINEUR si le défilement suffit · **✔ corrigé (10/12)** : « Travailler cette erreur » épinglé en bas du panneau, les moments défilent dessous — `fixes/final/screens/F7-mistake-lab-1920.png` |

F4 à F6 sont des écrans courts que les sessions ont laissés courts exprès (« contenu court ») : décision de l'utilisateur
au regard de sa règle « pas de vide » (`feedback-no-layout-gaps`).

### Nouveaux MINEUR

Revue d'une partie › À qualifier : repère « ○ 27:00 » au bout d'un axe qui finit à 25:00, libellés de 7-8 px à 1440 ;
Statistiques › Champions : colonne Champion sans nom (icône seule) ; Champions 1024 : « Avec qui tu gagnes » passe sous la
ligne de flottaison (défilement visible) ; « 31 » / « %. » et « · 84 parties » en début de ligne (espaces insécables) ;
Profil › Tournois : « Orion Gami… » coupé à 1920 (régression) ; Aide › Fonctionnalités : boîtes d'astuce non alignées,
« GG / FF » coupé avant le guillemet ; Scouting 1920 : colonnes inégales, « 72 % » contre « 54% » ; Stats collectives :
tuiles coupées à 1024, radar « LANING PHASE » sur « CS@15 », légende violette contre trait or en Latte ; trait rouge de
l'heure posé sur un libellé d'heure (grille verrouillée, comportement voulu le 07/12).

### Ce qui tient

Tous les BLOQUANT, N1 contre le schéma de prod, les fallbacks de prod, les barres de défilement sur toutes les palettes,
plus aucun défilement de page (desktop et web), calendrier du Planning verrouillé intact (toutes les commandes du haut
en place), cartes du Lobby inchangées, et la quasi-totalité des IMPORTANT du contre-audit.

---

## Lot du 10/12 (10/12/2026)

> Session Audit, relecture seulement, rien corrigé ni commité. Lot : demandes de `docs/notes/DEMANDES_10-12.md` et
> lignes « 10/12 » de `docs/DECISIONS.md`, hors « Fiches matchup » (en cours). Captures : `docs/audits/v2-pre-release/lot-10-12/`
> — `obsidian/` et `latte/` (balayage, **barres de défilement visibles**), `recap/` (recaptures après les éditions en cours),
> `flows/` (A- Stats collectives et sessions non planifiées, B- Accès / enregistreur / Discord, C- Aide, tutoriel, review au coach, Mon plan).
> Attention : d'autres sessions éditaient pendant le balayage (l'entrée « Fiches matchup » n'apparaît qu'à 1920 dans
> `obsidian/`) ; les points douteux ont été recapturés dans `recap/`.

**Verdict : 1 BLOQUANT (Mon plan illisible à partir de 1280 px), 15 IMPORTANT (I-10.1 à I-10.15 ; I-10.16 tient), ~40 MINEUR. La v2.0 ne part pas avant B-10.1,
et avant l'application (revue Cyber + go) des migrations du 10/12 dont dépendent les fonctions livrées.**

### Vérifications automatiques

| Commande | Résultat |
|---|---|
| typecheck (3 configs) / lint / i18n | ✅ 0 erreur ; lint 0 erreur, 3 avertissements ; 10 610 clés |
| `npx vitest run` | ✅ 403 fichiers, 4 229 / 4 229 |
| PGlite (44 scripts) | ⚠ 1 991 PASS, 2 FAIL dans `test-wellbeing-planning-alerts.mjs` (« both players are asked » : 0 question, puis TypeError). Test et migration inchangés depuis le 07/12, verts à 04:15, rouges à 21:17 heure de Paris : test dépendant de l'heure (question « la veille à 10:00 / 22:00 Paris »), à rendre déterministe. ✅ corrigé 10/12 : horloge fixe (jeudi 13:00 Paris, `WELLBEING_TEST_AT` pour rejouer une autre heure), 100/100 à 13:00, 04:15 et 00:30 (heure d’été). Nouveaux scripts verts : team-invite-packs 108, unplanned-team-sessions 52, shared-reviews 130 ; realtime-shared-publication réparé (38) |
| web / site build | ✅ ; site toujours sur beta.22 |
| Balayage (600 états, 2 palettes × 3 tailles, barres visibles) | ✅ 0 défilement de page, 0 défilement horizontal, 0 frontière d'erreur, 0 clé brute, 0 erreur console |
| Verrous | ✅ cartes du Lobby identiques à `final/` ; calendrier du Planning et commandes du haut identiques, sauf les deux ajouts décidés le 10/12 (« Mes dispos » du staff, pastille « tâches » dans l'en-tête des jours). `WeekGrid.tsx` modifié : à confirmer par le Chief |

### BLOQUANT

| # | Écran | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|---|
| B-10.1 | Mon plan › Objectifs du coach / Plan de développement / Mon bilan | ≥ 1280 (1440, 1920), 2 palettes | Le contenu de « Focus & expériences » reste affiché sous chaque autre onglet : deux couches de cartes se superposent, illisibles, y compris le départ et la fin de « Faire mon propre bilan ». Cause : `MyPlanPage.tsx:153`, `cn(pane('focus'), wide && 'flex …')` — tailwind-merge remplace `hidden` par `flex`. À 1024 c'est correct | `lot-10-12/recap/plan--tab1-obsidian-1440.png`, `flows/C-plan-tab3-obsidian-1920.png`, `flows/C-bilan-6-done-obsidian-1440.png` | BLOQUANT · ✅ corrigé 10/12 : seul l'onglet actif est rendu (0 carte de « Focus » sous les 3 autres onglets, 2 palettes × 3 tailles), `lot-10-12/fix-mon-plan/` |

### IMPORTANT

| # | Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|---|
| I-10.1 | Prod actuelle · migrations du 10/12 | — | `20261210170000_unplanned_team_sessions`, `20261210183000_revoked_invites_cleanup`, `20261210183100_team_invite_packs`, `20261210214500_shared_reviews` (et `…matchup_boards_shared`) non appliquées : sans elles, invitations révoquées seulement masquées (pas supprimées), packs d'équipe / passation / avertissement analyste / notification inopérants, envoi de review au coach « pas encore disponible ». Les colonnes nouvelles ont des replis (`teamSessionHistoryCore.ts:319-324`, `teamSessionsCore.ts:30-35`, `accessCore.ts:377-378`) | — (code) | IMPORTANT (à appliquer avant la v2.0) |
| I-10.2 | Prod actuelle · sessions non planifiées | — | ✅ corrigé 10/12 : la question et le bouton « Session d’équipe » de l’Historique attendent que le serveur ait `create_unplanned_team_session` (sonde sans écriture, `unplannedServerReady`) ; sinon rien n’est proposé, et un échec PGRST202 donne « pas encore disponible ». ~~La question « Vous jouez avec x coéquipiers… » est posée (détection locale, sans vérifier que le serveur est prêt : `unplannedTeamSession.ts:192-210`), puis « Oui » et le passage depuis l'Historique échouent tant que `create_unplanned_team_session` n'existe pas~~ | — (code) | IMPORTANT |
| I-10.3 | Site · politique de confidentialité | — | La ligne « Groupes créés par un lien d'équipe (bêta) » est dans `src/legal/privacy.fr.md` / `.en.md` mais absente des 4 pages du site (`site/src/legal/*.html`, `site/public/…`) ; version toujours « 0.5 · 6 décembre » | — | IMPORTANT · **✔ corrigé (10/12)** : ligne ajoutée dans `site/src/legal/confidentialite.html` et `privacy.html`, `site/public` reconstruit (`npm run site:build`), version inchangée ; pas déployé |
| I-10.4 | Mon plan (décision « 3 colonnes à partir de 1600 px ») | 1600 / 1920 | Les 4 onglets restent ; les 3 colonnes ne sont que dans « Focus & expériences » (Ta priorité · Aussi à surveiller · Historique), pas Ta priorité / Historique + objectifs du coach / Plan de développement côte à côte ; à 1920 ces colonnes sont vides sur 400-470 px | `flows/C-plan-tab0-obsidian-1920.png` | IMPORTANT · ✅ 10/12 : Ta priorité et Aussi à surveiller côte à côte, l'Historique dessous sur toute la largeur (2 puis 3 expériences par rangée), cadres à la taille du contenu (≤ 74 px de plus que leur contenu à 1920) |
| I-10.5 | Stats collectives · contrôles natifs | toutes | `<select>` natif « Min. du roster » et « Rôle compté » (`CollectiveStatsTab.tsx:366`, `:380`), case native « Sessions non planifiées » | `flows/A-team-players-menu-set-obsidian-1440.png` | ✅ corrigé 10/12 : select stylé (Min. du roster), rôle compté en segments, interrupteur « Sessions non planifiées » |
| I-10.6 | Stats collectives · menu Joueurs / onglet Joueurs | 1024 | Le menu ouvert dépasse de ~90 px à droite et en bas (25 px de défilement de page) ; onglet Joueurs : 11 px de défilement de page en Latte | `flows/A-team-menu-obsidian-1024.png`, `flows/A-team-players-latte-1024.png` | ✅ corrigé 10/12 : menu calé dans la fenêtre avec défilement interne ; 0 px de défilement à 1024, Joueurs compris (2 palettes) |
| I-10.7 | Stats collectives avant le premier « Actualiser » | toutes | Ce que voit une équipe à la première ouverture : Récap fait de grandes cartes vides (« Aucune partie avec timeline »), Parties dit « 0 partie » sous un en-tête à 63 parties, et Objectifs garde l'ancienne courbe « Écart d'or moyen » que la décision retire (les nouveaux winrates n'apparaissent qu'avec les données, `CollectiveStatsTab.tsx:434`) | `lot-10-12/recap/obsidian/team-stats-1440.png`, `…/team-stats--objectifs-1440.png` | ✅ corrigé 10/12 : invitation au premier calcul (Récap, frise, Objectifs) ; plus de « 0 partie » ni d’ancienne courbe |
| I-10.8 | Frise interactive · clic sur une partie | 1440 | Une partie de session d'équipe ouvre la session (pas la partie) ; une flex ouvre `/stats/<matchId>` (stats perso). « Partie → sa fiche » n'est rempli qu'en partie | `flows/A-team-frieze-game0-obsidian-1440.png` | ✅ corrigé 10/12 : partie de session → la session sur cette partie (`?match=`) ; autre partie → sa fiche (résultat, joueurs, objectifs, frise, écart de gold) |
| I-10.9 | Radar Empreinte (Fiche d'équipe, Fiche joueur) | 1440 / 1920 | « LANING PHASE » sur « CS@15 », libellés sur le polygone (« Eff » lu « Fff ») | `flows/A-team-filters-games-obsidian-1440.png`, `lot-10-12/obsidian/team-stats--fiche-joueur-1920.png` | ✅ corrigé 10/12 : libellés ancrés hors du polygone, catégories en légende au-dessus |
| I-10.10 | Sessions d'équipe · session non planifiée | 1024 / 1440 | ✅ corrigé 10/12 : badge « Non planifiée » (bordure pointillée) à la place du titre dans la liste et à côté du type dans l’aperçu, à 1024 et 1440 (`captures/unplanned-10-12b/u-teamsessions-*`). ~~Titre coupé, aucun badge « non planifiée », étiquetée « Scrim » : indiscernable d'un scrim planifié~~ | `flows/A-unpl-4-teamsessions-setup-obsidian-1440.png` | IMPORTANT |
| I-10.11 | Paramètres › Comptes (vue admin) | toutes | Colonne droite (Compte Ascend + Inviter + « Lien d'équipe · 7 places ») de 967 px de plus à 1440 contre ~740 à gauche : moitié gauche vide en défilant | `flows/B-f2-settings-invites-obsidian-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : vue admin : « Inviter sur Ascend » sous « Comptes liés », « Sauvegarde & Sync » sous « Compte Ascend » : 1 143 / 1 113 px à 1440, mêmes bas à 1920 ; sans la carte admin, rangement inchangé — `fixes/acces-10-12/settings-comptes-1440.png` |
| I-10.12 | Tutoriel guidé | toutes | « Ne plus montrer » est une case à cocher native | `flows/C-tour-player-7-obsidian-1440.png` | IMPORTANT · **✔ corrigé (10/12)** : interrupteur de l'app (`Switch`) |
| I-10.13 | Aide › Le cycle / Astuces · Bilan étape 5 · vue coach | 1440 / 1920 | Boîtes d'étape de 150-210 px pour une ligne ; Astuces étirées à 1920 ; étape « Focus » du bilan : moitié droite vide (✅ 10/12 : à droite ton focus et le KPI non mesurable, chaque colonne défile seule) ; vue coach d'une review reçue : « Ressenti et analyse » vide sur 250-420 px. ✅ **vue coach corrigée (10/12)** : les reviews reçues passent en bandeau au-dessus, la review prend la largeur, « Ressenti et analyse » prend la hauteur de son texte sous les notes (sous 1280 : à côté des notes) ; vérifié 1024 / 1440 / 1920, 2 palettes, sans trou en bas (`.harness/_sharecoach1012.mjs`, 72/72) — Aide et Bilan restent à leurs sessions | `flows/C-help-1-obsidian-1920.png`, `flows/C-bilan-5-focus-obsidian-1440.png`, `flows/C-share-coach-view-latte-1920.png` | IMPORTANT · **✔ partie Aide corrigée (10/12)** : Le cycle = capture sur toute la largeur + 3 étapes en une rangée (38-58 px) ; Astuces = lignes à leur hauteur (50 px), la page de l'astuce choisie et le lecteur prennent le reste à partir de 1280. Bilan et vue coach : hors de ma zone |
| I-10.14 | Management › Essais | 1920 | Logo du groupe cassé (icône d'image manquante) dans le sélecteur ; panneau du candidat sans ses tuiles WR / KDA / KP (~450 px vides) alors qu'elles sont là à 1024 | `lot-10-12/obsidian/management--essais-1920.png` | IMPORTANT (régression) · **✔ corrigé (10/12)** : tuiles WR / KDA / KP gardées pendant le chargement (squelette au lieu de la liste nue, c'était un flash), parties ouvertes d'office à ≥ 1536 × 960, logo : une URL en échec ne réaffiche plus l'icône cassée (masqué jusqu'au chargement) — `fixes/lot-10-12/essais-1920.png` |
| I-10.15 | Labo d'erreurs › Détail de l'erreur | 1024 / 1440 | Le nouvel encart collant « Fais-en ton objectif / Travailler cette erreur » cache Début / Milieu / Fin et la prescription (1024), la fin du Codex et « Objectif d'entraînement » (1440) | `lot-10-12/obsidian/mistakes--d-tail-de-l-erreur-1024.png`, `…/mistakes-1440.png` | IMPORTANT (régression) · **✔ corrigé (10/12)** : encart sorti du collant : sous le résumé, dans le flux (indice + bouton sur une ligne), plus rien de caché à 1024 / 1440 — `fixes/lot-10-12/mistakes-detail-1024.png`, `fixes/lot-10-12/mistakes-1440.png` |
| I-10.16 | Planning / Paramètres · trous de 1920 | 1920 | ✅ corrigés (Détail, Tâches, Paramètres) ; restent 90-180 px dans quelques cartes de Paramètres (MINEUR) | `flows/C-settings-videos-obsidian-1920.png` | (tient) |

### MINEUR (regroupés)

- ✅ **Stats collectives** (corrigés 10/12, sauf les cases natives de l'Historique, autre page) : sous-titres des tuiles coupés à 1024, légende de la heatmap coupée, « Pas de données pour cette carte » minuscule sur la minimap, bas de cartes vides (50-200 px), « Objectifs pris » en icônes seules, courbes pâles en Latte, marqueurs de la frise qui se chevauchent à 1024 (Latte), « âme : 15 / 24 » et « 1er drake : 100 / % » qui passent à la ligne, légende « Joueur » violette contre trait or (Latte), cases natives de l'Historique (déjà là).
- ✅ **KPI suivis** (corrigés 10/12) : unité de la cible sur deux lignes à 1024, recherche qui parle encore de « fiches de session », « 25:00 » avant « 20:00 », « Herald » contre « héraut ».
- ✅ **Sessions non planifiées** (corrigé 10/12) : ~~vouvoiement puis tutoiement, « de Ascend Esport » ; « Repasser en solo » demande « Confirmer / Annuler » sans dire quoi~~ → « Tu joues avec… de ton équipe », « pour {{group}} », confirmation « La retirer de Sessions d’équipe ? · Oui, repasser en solo » (détail au survol : supprimée pour toute l’équipe, les parties restent).
- **Accès** : champs E-mail / Note écrasés ; « Révoquer les liens » sans confirmation ; « owner » contre « Propriétaire » ; l'avertissement joueur renvoie à « Groupes » alors qu'il y est ; noms du staff coupés dans « Dispos des joueurs » (1440) ; « Mes dispos » renvoie un jour inchangé et affiche le toast sans changement ; « Créneaux communs » montre moins de créneaux (+3 autres). **✔ corrigé (10/12)** : champs sur leur ligne (341 / 256 / 376 px) ; révocation confirmée ; « propriétaire » partout en français ; l'avertissement dans Groupes renvoie à « Ce que ce groupe peut voir » plus bas (celui du dock à Management › Groupes) ; staff sous une ligne « Staff », noms entiers ; « Mes dispos » sans changement ferme sans toast et n'envoie que les jours modifiés ; sous 1280 px dispos et créneaux côte à côte : les 5 créneaux — `fixes/acces-10-12/`.
- ✅ **Enregistreur** (corrigé 10/12) : ~~« Traitement du micro » rangé dans « Vidéos, fichiers et son › Audio » et non « Enregistrement »~~ → déplacé dans la carte Enregistrement (visible aussi sans enregistrement auto) ; ~~« Actualiser » du Scouting et du Champion Pool sans bouton « Annuler » à côté~~ → « Annuler » à côté de « Scouter tout » / du scout d'un joueur, de la synergie et des deux « Actualiser » du Champion Pool.
- ✅ **Mon plan / bilan** (corrigé 10/12, `lot-10-12/fix-mon-plan/`) : un fondamental jamais noté s'ouvre à 0/10 et « Suivant » passe, blocage seulement à la fin ; minimum « 3 à 6 » non imposé (`assessTargets` accepte 1) ; libellés du rail sur deux lignes à 1024 ; étapes courtes vides à 1920 ; fondamentaux maîtrisés cachés sous « Titres » sous 1280 px. → « –/10 » et « À noter », « Suivant » attend la note ; 3 à 6 imposé (Ascend complète sous 3) ; rail sur une ligne (numéros seuls sous 1280) ; « Où en es-tu ? » montre les faits reliés, « Plan » montre « Tes sessions automatiques » ; maîtrisés dans « Chemin d’ascension » sous 1280.
- **Tutoriel** : la bulle couvre ce que l'étape décrit (en-tête du tableau de bord, liste de la Revue à 1024) ; entrée coupée sous le logo après défilement. **✔ corrigé (10/12)** : la bulle se range dans une bande réservée en bas de la colonne principale, elle ne couvre plus rien (audit final) ; l'entrée est centrée dans le menu.
- **Aide** : captures d'écran coupées au bord droit (« Lab », « Émeraud ») à 1024 / 1440, floues à 1920, toujours en Obsidian dans Latte ; touches peu contrastées en Latte. **✔ corrigé (10/12)** : captures en 1,4× (1208 × 1000), Obsidian pour les palettes sombres et Latte pour les claires, toute la largeur visible (seul le bas est rogné) ; touches en relief (fond surface, cadre fort).
- **Review au coach** : ~~toutes les tâches ouvertes sont proposées, pas seulement les tâches de review~~ ✅ (10/12 : seules les tâches de review, `isReviewTask` : demande de POV ou titre review / revue / revoir / VOD / POV / replay / analyse / regarde) ; lecteur YouTube sous l'origine Electron : ✅ vérifié, **❌ en panne** : l'app packagée charge le renderer en `file://` et YouTube refuse l'embed (« Error 153 Video player configuration error »), même avec un en-tête Referer ; la même page servie depuis une origine https (ex. `https://app.asc3nd.app`) joue. Touche **tous** les lecteurs YouTube intégrés de l'app installée (review externe, Review VOD, POV de session, vue coach) ; le harness et `npm run dev` (http://localhost) ne le montrent pas. Sonde : `.harness/_ytorigin1012.mjs` / `_ytorigin1012b.mjs`. → **BLOQUANT, ✅ corrigé le 10/12** (go du Chief) : page de lecteur `http://ascend-player.localhost/embed/yt` servie par le process principal (`electron/main/youtubeRelay.ts`, seulement pour le renderer `file://` ; seul ce chemin répond, le reste du http passe tel quel, le https n'est jamais intercepté), qui intègre youtube-nocookie et relaie le postMessage (id à 11 caractères, origine et source vérifiées des deux côtés, commandes limitées à seekTo / pauseVideo / playVideo) ; tous les iframes YouTube passent par `appEmbedUrl` (`src/lib/youtubeEmbed.ts`) ; CSP `frame-src` = cette page + les hôtes YouTube. Vérifié dans l'app construite (`npm run build`, `file://`) : `tests/e2e/youtubeRelay.spec.ts` (NXM_E2E_NETWORK=1) — lecture, saut par timer de note, intégration simple en autoplay, commande hors liste refusée. Revue Cyber demandée.
- **Divers** : Coaching › Joueurs « Discipline review : 100 % » sous la barre ; Draft Sim : une vignette vide à 1920 ; Bien-être 1024 : deux barres imbriquées ; « Envoyer les disponibilités de la sem… » coupé ; Profil › Tournois « Orion Gami… », colonnes inégales ; Salle des trophées « Staff · Commu… » (régression, la barre prend la largeur) ; Latte : restes or / olive (barres, curseurs sombres, rangée beige) ; test PGlite dépendant de l'heure. · **✔ corrigé (10/12)** sauf le test PGlite : discipline décollée de la barre (`fixes/lot-10-12/coaching-joueurs-1440.png`), vignette Draft Sim avec le nom tant que l'icône manque (`fixes/lot-10-12/draft-sim-1920.png`), Bien-être 1024 une seule barre (`fixes/lot-10-12/bien-etre-1024.png`), titres de tâches sur deux lignes (`fixes/lot-10-12/taches-1440.png`), Tournois : adversaires à la ligne et colonnes jusqu'au bas (`fixes/lot-10-12/profil-tournois-1920.png`), cartes de tournoi « Staff · Commune » à la ligne, Latte : `--series-gold` suit l'accent quand il n'est pas or, la série la plus proche prend l'ancien or (`fixes/lot-10-12/latte-management-1440.png`)

### Ce qui marche

- **Stats collectives v2** : 5 onglets (Récap, Parties, Joueurs, Fiche joueur, Objectifs ; « Fiches de session » fusionné), filtres partagés entre onglets et après rechargement (source, période, min. du roster, rôle par joueur, sessions non planifiées — vérifié par les appels), winrate par side, objectif le plus pris, heatmap en carrousel avec choix du côté, « Écart de gold » dans Récap, Objectifs avec drake / soul / héraut / grubs 1-2-3 / gold après nash, ancestral et échange (une fois les données là), frise : événement → enregistrement `?at=` ou POV YouTube `&t=`.
- **KPI suivis** : 36 KPI avec recherche, valeur actuelle, unité et tendance avant la cible, cible suggérée.
- **Sessions non planifiées** : passage solo ↔ équipe depuis l'Historique, la session rejoint Sessions d'équipe ; question posée une fois par session, avec ≥ 2 coéquipiers du groupe dans le camp allié.
- **Accès** : « Mes dispos » pour coach et manager ; invitations révoquées masquées et supprimées par un trigger ; packs de 7 liens, passation avec « Analyste » par défaut, avertissement côté joueur et sur `/invite`, notification traduite ; tâches à échéance visibles par chaque personne concernée seulement (5 vues testées).
- **Enregistreur** : traitement du micro Léger / Moyen / Fort (passe-haut, gate, compresseur ; `afftdn` pour l'ancien enregistreur) ; « Annuler » sur les rafraîchissements avec délais (90 s, 60 s, 150 s).
- **Discord** : la carte remplit toute l'image (480 × 874, 0 % de noir, coins transparents).
- **Aide et tutoriel** : tutoriel joueur, coach, manager (8 étapes) et sans équipe (7), Suivant / Précédent / Passer / Terminer / Échap, ne revient pas après « Terminer », relançable depuis l'Aide ; Aide en 3 onglets avec aperçus et « Essayer ».
- **Review au coach** : « Envoyer au coach » depuis une review externe et une review de partie (URL YouTube, `youtu.be?t=` lu), avec ou sans tâche (tâche complétée), « Retirer l'envoi », vue coach avec lecteur YouTube, notes qui font sauter la vidéo et notes du coach au timer.
- **Mon plan** : bilan en 6 étapes de bout en bout (rétrospective LP nuancée, faits de jeu, liens aux fondamentaux, KPI non mesurables, plan à échéances, « ? »), réévaluation demandée par le coach, « Réévaluer mes fondamentaux » dans le Profil, plus de « diplômé » dans `fr.json`.
- Plus aucun défilement de page sur les 600 états balayés.

---

## Vérification finale v2.0 (10/12/2026)

> Session Audit, relecture seulement : rien corrigé, rien commité, rien écrit en production. Captures :
> `docs/audits/v2-pre-release/v2-final/` — `obsidian/` et `latte/` (balayage complet, barres de défilement visibles,
> Fiches matchup comprises), `recheck/` (lignes du « Lot du 10/12 » rejouées), `new/` (nouvelles fonctions).

**Verdict : aucun BLOQUANT. La v2.0 peut partir une fois les migrations du 06/12 au 10/12 appliquées (revue Cyber + go
de l'utilisateur, dont `20261206200000_group_live_awards`). Restent 6 IMPORTANT, contraires aux règles d'écran ou au code
propre, à corriger avant ou à faire accepter : liste plus bas.**

### Vérifications automatiques

| Commande | Résultat |
|---|---|
| typecheck (3 configs) / lint / i18n | ✅ 0 erreur ; lint 0 erreur, 3 avertissements ; 11 023 clés |
| `npx vitest run` | ✅ 416 fichiers, 4 385 / 4 385 |
| PGlite (46 scripts) | ✅ 2 111 PASS, 0 FAIL (le test Bien-être est maintenant à heure fixe) |
| web / site build | ✅ ; le bouton de téléchargement du site pointe toujours sur beta.22 |
| Build empaqueté `electron-builder --dir` (Electron 45.4.1, sortie dans le scratchpad) | ✅ `app.asar.unpacked` contient `prisma-client` (moteur `query_engine-windows.dll.node`), `node_modules/ffmpeg-static` (`ffmpeg.exe`, 82,8 Mo), `node_modules/uiohook-napi` (prebuild `win32-x64`), plus onnxruntime, `@native-audio-node`, `@img` |
| Démarrage de l'app empaquetée | ✅ lancée avec un dossier de données isolé (`NEXUSMIND_USER_DATA`, jamais les données de l'utilisateur) : fenêtre « Ascend » ouverte, 62 migrations locales appliquées, tags créés ; fermée ensuite. `app-update.yml` absent : normal pour `--dir`. **Mais** une erreur au démarrage, voir F-1 |
| Balayage (618 états, 2 palettes × 3 tailles, barres visibles) | ✅ 0 défilement de page, 0 défilement horizontal, 0 frontière d'erreur, 0 clé brute, 0 erreur console |
| Verrous | ✅ cartes du Lobby inchangées ; calendrier du Planning et commandes du haut inchangés (hors ajouts décidés le 10/12) |

### `npm audit`

`npm audit --omit=dev` : 1 vulnérabilité. `npm audit` complet : 19 (3 critiques, 3 hautes, 13 modérées). Ce qui part dans
l'app installée (vérifié dans `app.asar` et dans le bundle) :

| Paquet | Version | Où | Gravité | Avis | Portée réelle |
|---|---|---|---|---|---|
| `zod` | 3.25.76 | `app.asar` (validation des IPC du process principal, 53 fichiers) | haute | GHSA-mrhx-c7xc-m3w5 : mémoire épuisée sur une collection énorme | entrées venues du renderer isolé (sandbox) : déni de service local seulement. Correctif = zod 4 (majeure) |
| `react-router` / `react-router-dom` | 6.30.6 | bundle du renderer desktop + web app | haute (+ modérées) | GHSA-x8j4-g9rr-8j87 ReDoS dans `matchPath` (barre oblique finale) ; GHSA-wrjc-x8rr-h8h6 redirection par `\` dans `<Link>` / `useNavigate` ; GHSA-7m2v-44vx-v55w et GHSA-337j-9hxr-rhxg (data routers / SSR) : non concernés (HashRouter, pas de SSR) | côté client seulement. Correctif = v7 (majeure) |

Les 17 autres ne partent pas : outillage de build et de test (`electron-builder`, `app-builder-lib`, `dmg-builder`,
`electron-winstaller`, `@electron/asar`, `@electron/universal`, `temp`, `rimraf`, `glob`, `minimatch`, `tar`,
`cross-spawn` — critique, `vitest`, `@vitest/mocker`, `tinypool` — critiques). `zod` et `react-router` ont déjà une
dérogation écrite (critère SEC-5, `AUDIT_SECURITE.md` § 1).

### Intégrité de ce rapport

Comparé à ma rédaction d'origine :
- **7 lignes ont perdu leur gravité**, remplacée par la note de correction : B2 et B8 (premier audit), I-10.5 à I-10.9
  (« Lot du 10/12 »). Le texte du problème est intact ; la gravité d'origine était BLOQUANT (B2, B8) et IMPORTANT (I-10.5 à I-10.9).
- **Le paragraphe non relu** : dans le « Lot du 10/12 », MINEUR « Review au coach », ma phrase « lecteur YouTube non vérifié
  sous l'origine Electron (CSP OK) » a été remplacée par le texte d'une autre session (Error 153, BLOQUANT, relais https).
  Ce n'est pas de l'Audit. Le constat, lui, est vérifié ci-dessous (relais : ✅ en code ; e2e non lancé).
- I-10.2 et I-10.10 : mon texte gardé barré ; I-10.13 : texte ajouté dans ma cellule « Problème ». Le reste est conforme.

### Lignes du « Lot du 10/12 », rejouées

| Ligne | Verdict | Preuve |
|---|---|---|
| B-10.1 Mon plan | ✅ tient (1024, 1440, 1599, 1600, 1920, 2 palettes : 0 bloc « Focus » sous les autres onglets) | `v2-final/recheck/R-plan-tab1-obsidian-1920.png` |
| I-10.2 sonde serveur | ✅ tient (code : `unplannedServerReady`, `unplannedTeamSession.ts:67` ; tests 28/28) | — |
| I-10.3 site | ✅ fichiers à jour (4 pages) ; version « 0.5 · 6 décembre », non déployé | — |
| I-10.4, I-10.5, I-10.7 à I-10.15 | ✅ tiennent | `v2-final/recheck/R-*` |
| I-10.6 menu Joueurs à 1024 | ✅ tient à ma mesure (0 px, menu entier au-dessus de la barre du bas, 2 palettes) ; un premier passage avait mesuré 26-27 px, sans doute avant la dernière édition | `v2-final/recheck/Z-joueurs-menu-latte-1024.png` |
| MINEUR KPI, Sessions non planifiées, Accès, Enregistreur, Mon plan / bilan, Aide, relais YouTube, Divers | ✅ tiennent | `v2-final/recheck/` |
| MINEUR Stats collectives | ◐ « 26,2 détruites ·… » coupé à 1024, « Drake ancest… » coupé partout, marqueurs de la frise groupés à 1024 (Latte) · **✅ corrigé 10/12** : sous-titres KPI entiers (retour à la ligne), colonne des noms d'objectifs élargie (« Drake ancestral » entier), frise sous 1280 px : ligne de la partie au-dessus d'une piste pleine largeur (~700 px au lieu de ~380) et marqueurs proches décalés haut / bas selon la largeur réelle ; 72/72 captures sans défilement de page | `v2-final/recheck/R-stats-recap-obsidian-1024.png` · `audit-1012-stats/2-recap-obsidian-1024.png`, `audit-1012-stats/5-frise-latte-1024.png` |
| MINEUR Tutoriel | **✔ corrigé (10/12)** : la bulle se range dans une bande réservée en bas de la colonne principale (comme le dock des notices) ; la page raccourcit au lieu d'être couverte, contenu couvert = 0 à chaque étape (joueur et coach, 1024/1440/1920, Obsidian et Latte). Reste hors Tutoriel : le Tableau de bord à 1440 × ≤ 806 px fait chevaucher Empreinte sur Bilan de la semaine, avec ou sans tutoriel (visible sur l'étape 1) | `v2-final/recheck/R-tour-player-1-obsidian-1440.png` |
| MINEUR tâches de review | ✅ 10/12 : il faut une intention de review (review, reviewer, revue, revoir, analyse, regarde) ; « VOD », « POV » ou « replay » seuls ne suffisent plus (`isReviewTask`, testé : « Uploader les VOD… » écartée) | `v2-final/recheck/R-share-tasks-obsidian-1440.png` |

### IMPORTANT restants (6)

| # | Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|---|
| F-1 | Démarrage de l'app | — | `startMatchupLive` est appelé deux fois (`electron/main/index.ts:768` et `:770`, ligne dupliquée) : à chaque lancement, « Attempted to register a second handler for 'matchup-live:get' » en rejet non géré. Le premier appel fonctionne | `scratchpad` (journal de l'app empaquetée) | IMPORTANT · ✅ corrigé 10/12 : un seul appel, fonction idempotente |
| F-2 | Lecteur d'enregistrement · tout toast | toutes | Un toast (ex. « Note marquée » après la question du replay) va dans le dock du bas (~70 px) : la page défile de 49-55 px, la rangée de filtres sort de l'écran. ✅ **10/12** : dans le lecteur, les toasts flottent en haut à droite de la vidéo (`<ToastAnchor />`, `toaster.tsx`), hors du flux, jamais sur la barre ni les commandes ; ailleurs le dock reste (décision 07/12). « Note marquée » : 0 px de défilement, toast dans la vidéo, 1024 / 1440 / 1920, 2 palettes (`.harness/_final1012.mjs`) | `v2-final/new/N-rec-answered-obsidian-1440.png` | IMPORTANT |
| F-3 | Barre du lecteur, mode « Tous » | toutes | La pastille groupée « 211 » à 0:00 dépasse de 31 px à gauche de la barre, sur le bord de la barre latérale ; le regroupement enchaîne tous les repères à moins de 26 px. ✅ **10/12** : regroupement par fenêtres fixes (26 px, élargies à la pastille la plus large, nombre entier de fenêtres sur la barre), pastille au centre de sa fenêtre, gardée dans la barre (`groupMarkers`, `pillLeft`) ; partie à 211 repères : 12 / 19 / 30 pastilles à 1024 / 1440 / 1920, aucune hors de la barre, aucun chevauchement (tests + `.harness/_final1012.mjs`) | `v2-final/new/N-rec-badge-left-latte-1024.png` | IMPORTANT |
| F-4 | Fiches matchup · bandes de timing fort et question « en as-tu profité ? » | — | Seulement dans le lecteur d'enregistrement ; la Revue post-partie › Vidéo n'a ni l'un ni l'autre, alors que la décision dit « En review » | `v2-final/new/N-review-g5-latte-1440.png` | IMPORTANT · ✅ corrigé 10/12 : bandes, question et offre de remplir dans la Revue › Vidéo (GameRecordingPanel) |
| F-5 | Affichage des inputs · panneau de réglage | toutes | ✅ corrigé 10/12 : « Opacité » / « Taille » = `Slider` de l'app, « Clics souris » = `Switch` ; clavier vérifié (flèches 65 → 55 %, Espace coupe / remet la souris) ; 28 états, mesures propres (notes `inputs-10-12/*-panel-*.png`). Avant : curseurs et case natifs | `v2-final/new/N-in-panel-latte-1440.png` | IMPORTANT |
| F-6 | Fiches matchup · colonne gauche | 1440 / 1920 | Sous « Builds de runes », la colonne est vide sur ~340 / ~520 px | `v2-final/obsidian/matchups-1440.png`, `v2-final/new/N-mu-board-latte-1920.png` | IMPORTANT · ✅ corrigé 10/12 : la colonne finit avec son contenu (écart ≤ 11 px aux 3 tailles) |

Hors liste : défilement de 3 px du Planning à 1920 sur la route `/planning` du harnais seulement (la vraie page mesure 0).

### MINEUR

- ✅ (corrigé 10/12 : hauteur fixe et retour en haut à chaque onglet, liste Runes ajustée, nom d'objet localisé, « Condition de victoire », pastilles 11 px contrastées, runes estompées à 55 %) **Fiches matchup** : l'éditeur change de hauteur d'un onglet à l'autre ; onglet Runes : quelques cartes dans un grand
  panneau ; second écran « Trinity Force » en anglais (l'éditeur dit « Force de la trinité ») ; onglet « Win condition » ;
  pastilles « Prio / 6 / lvl 3 » de 10 px peu contrastées en Latte ; icônes de runes estompées pâles en Latte.
- **Affichage des inputs** : touches TAB / SHIFT / CTRL / ALT en anglais.
- **Relais YouTube** : accepte un parent d'origine « null » en plus de `file://` (sans danger : seulement seek / play / pause),
  renvoie l'état à « * », `protocol.handle('http')` voit passer tout le http de la session par défaut (relayé tel quel),
  un id hors 11 caractères garde l'ancien embed ; test e2e `youtubeRelay.spec.ts` non lancé (réseau).
- **Divers** : « suggé… » coupé dans la cible KPI à 1024 ; « Héraut » / « Herald » selon l'écran ; Crossmap vide avant le
  premier calcul ; bilan « Où en es-tu ? » avec 3 fondamentaux : moitié droite vide ; « Ton bilan précédent » vide sur ~300 px
  à 1920 (Latte) ; Dispos des joueurs : lignes staff « me » / « m1 » (sans doute le harnais) ; cases natives de l'Historique ;
  lien de téléchargement du site sur beta.22.

### Ce qui marche

- Toutes les vérifications automatiques, le build empaqueté et son démarrage ; 618 états sans défilement de page.
- Les 8 BLOQUANT du 07/12, N1, B-10.1 et tous les IMPORTANT du « Lot du 10/12 » tiennent.
- **Fiches matchup** : tableau en tuiles stylées (verdict, récap, complétude, Prio, timings), recherche et filtres (dont le
  keystone), remplissage (`matchupsSave`), éditeur à 4 onglets avec timings forts et sélecteur de runes par keystone, « Ajouter
  un build de runes », Équipe / Partager / Importer, export CSV (BOM, CRLF, `;`, 22 colonnes en français, garde contre les
  formules) et PDF (A4, fenêtre cachée sandboxée, JavaScript coupé), second écran, bandes de timing fort et question au niveau 2.
- **Bandes d'avance du replay** avec points d'événement ; « Moment suivant » s'arrête sur l'avance.
- **Relais YouTube** : tous les iframes passent par `appEmbedUrl` / `youTubeEmbedSrc`, page relais à CSP stricte (hash),
  id de 11 caractères, source et origine vérifiées dans les deux sens, 4 commandes seulement ; CSP `frame-src` du build à jour.
- **Affichage des inputs** : désactivé par défaut (code et Paramètres) ; capture seulement pendant l'enregistrement d'une partie,
  fenêtre League au premier plan, chat fermé, sans position de souris, local ; touches et boutons de souris à 65 % dans la
  vidéo, jamais sur la barre, la question ou le panneau.
