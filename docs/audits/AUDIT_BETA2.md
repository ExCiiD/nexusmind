# Audit avant la 2.0.0-beta.2 (10/12/2026)

> Session **Audit** : relecture seulement, rien corrigé, rien commité.
> Base : dossier de travail au 10/12 au soir (HEAD `06bc2f9d`, 2.0.0-beta.1, + 712 entrées non commitées, dont le site `site/` qui
> ne fait pas partie de l'app).
> Captures : `docs/audits/beta2/sweep/<thème>/` (82 écrans et onglets × 1024×768, 1440×900, 1920×1080 × Obsidian et Latte, 492 captures)
> et `docs/audits/beta2/flows/` (parcours). Harnais `ui-harness-nohmr` (port 5249), sans CSP, données fictives : les lignes
> *(harnais)* sont des limites du harnais, pas des bugs de l'app.
> **Hors périmètre (consigne du Chief, 10/12) : le lien d'invitation de groupe est en refonte** (nouvelle décision : lien créé par
> l'admin pour une équipe vide, rôle choisi à l'inscription). Son parcours et ses migrations (20261211100000, 100200, 100300) sont
> marqués « en refonte » et non jugés ici ; un re-contrôle court suivra.

## Synthèse

| Gravité | Nombre |
|---|---|
| **BLOQUANT** | 3 |
| **IMPORTANT** | 17 |
| **MINEUR** | 33 (dont 6 *(harnais)*) |

Verdict : **la beta.2 ne part pas en l'état.** Deux bloquants sont des corrections d'une ligne (lint, lien `null`) ; le troisième
est une question de périmètre : l'app contient le panneau du lien de groupe, qui appelle des fonctions serveur en refonte.
Le reste (paquet, migrations DevAdmin et Labo, tests) tient.

## Vérifications automatiques

| Commande | Résultat |
|---|---|
| `npm run typecheck` (4 tsconfig) | ✅ EXIT 0 |
| `npm run lint` | ❌ **EXIT 1** : 1 erreur `site/src/pages/shell.mjs:86` (`accessAnchor` inutilisé) — fichier du site, mais `scripts/release.ps1` lance `lint` et s'arrête. 3 avertissements : `scripts/calibrate-tempo.ts:149` (×2), `src/pages/TeamLab/TeamMistakeLabPage.tsx:81` (dépendance `group`, ✅ corrigé 10/12) |
| `npm run check:i18n` | ✅ 11 314 clés, fr/en synchronisées |
| `npx vitest run` | ✅ 427 fichiers, **4 502 / 4 502** |
| PGlite (les **51** scripts `scripts/test-*.mjs`, PGlite 0.3.16) | ⚠ 47 scripts verts, **2 308 PASS, 0 FAIL** ; **4 scripts s'arrêtent avant le premier contrôle** : `test-access-requests`, `test-backups-quota`, `test-incident-hardening`, `test-realtime-shared-publication` → `20261211100000_group_invite_links.sql: column "email_confirmed_at" of relation "users" does not exist`. Le bouchon `auth.users` de `scripts/lib/pgliteSupabase.mjs:30` n'a pas cette colonne (la prod l'a) ; les nouveaux scripts l'ajoutent eux-mêmes, les anciens rejouent toutes les migrations sans l'ajouter. Test, pas l'app ; mais ces 4 scripts ne vérifient plus rien |
| `npm run web:build` | ✅ EXIT 0 |
| `npm run build` (electron-vite) | ✅ ; renderer `index-*.js` **3 079 ko** (2 722 ko à la beta.1 : +357 ko, dépasse les 3 Mo notés à l'audit v2 ; aucun seuil n'est appliqué) |
| Nouveaux hôtes externes dans le code beta.2 | aucun (seulement `ddragon.leagueoflegends.com`, déjà autorisé) : CSP inchangée |

### Paquet `electron-builder --dir` (sortie dans le scratchpad, pas dans `release/`)

- Build sans « cannot find path for dependency » ; `ffmpeg.exe` conforme à son SHA-256 épinglé ; `prisma-client` et `node_modules` sont de vrais dossiers (pas de jonction).
- `app.asar` : `prisma-client` ✅ (21 entrées, déballé : `query_engine-windows.dll.node` présent), `@supabase/auth-js` ✅ (77), `@supabase/realtime-js` ✅ (52), `js-yaml` ✅ (37), `fs-extra` ✅ (42), `node-gyp-build` ✅. Migration locale `20261210233000_rune_page_variants` présente.
- `app.asar.unpacked` : `uiohook-napi` ✅, `ffmpeg-static` ✅, `onnxruntime-node` ✅. `app.asar` 50 Mo.
- `prisma-client` régénéré : `baseId` / `opponent` (RunePage) présents ; l'écart avec `prisma/schema.prisma` n'est que l'alignement des colonnes.
- **Démarrage** avec `NEXUSMIND_USER_DATA` isolé : 63 migrations locales appliquées (dont `rune_page_variants`), 27 tags d'erreur créés, réparation des customs OK ; la fenêtre affiche l'accueil (« Ton travail post-game, au même endroit »), **0 erreur console** (lu par CDP). Seule ligne d'erreur attendue : `app-update.yml` absent (build `--dir`). Les lignes « Renderer process crashed / GPU exit 143 » tombent à la seconde de l'arrêt forcé par `timeout` (vérifié par horodatage) : c'est l'arrêt, pas un plantage.
- `package.json` est encore en **2.0.0-beta.1** : à monter (avec `package-lock.json`) avant le commit de release.

## Migrations nouvelles depuis `20261210234600`

Production (lecture seule, `list_migrations`, projet NexusMind) : dernière appliquée `20261210151227 scouting_purge_on`. Aucune des
migrations ci-dessous n'est appliquée. Pas de collision d'horodatage (aucun préfixe en double dans `supabase/migrations/`).

| Ordre | Migration | Rollback | Test PGlite | En prod | Remarque |
|---|---|---|---|---|---|
| — | `20261210234700_team_rofl_purge_on` (beta.1) | ✅ | (team-session-rofls) | **❌ non appliquée** | Préexistant : la purge des replays d'équipe n'est pas allumée en prod alors que la politique 0.6 annonce « supprimés au patch suivant, 30 jours au plus ». À appliquer ou à dire |
| 1 | `20261211100000_group_invite_links` | ✅ | ✅ 82/82 | non | **en refonte** (retire aussi le pack d'équipe : `delete` de `group_members` pour les créateurs de pack, sauvegardés dans `private.pack_creator_seats_removed`) |
| 2 | `20261211100100_devadmin_view` | ✅ | ✅ 53/53 | non | DA1, DA2, DA3 traités (bloc `insufficient_privilege` autour du trigger de `storage.objects`, rollback qui le garde). **Le test applique 100000 avant** : à relancer quand le lien sera refait. Aucune dépendance SQL vers 100000 |
| 3 | `20261211100200_group_link_unconfirmed_purge` | ✅ | ✅ 21/21 (test-group-link-purge) | non | en refonte (dépend de 100000) |
| 4 | `20261211100300_group_link_unconfirmed_purge_on` | ✅ | ✅ (même script) | non | en refonte |
| 5 | `20261211120000_team_lab_peer_detection` | ✅ | ✅ 87/87 | non | TL1 (slugs du catalogue, libellé côté serveur), TL2 (verrou consultatif), TL4 (300/h, code unique) traités |
| local | `prisma/migrations/20261210233000_rune_page_variants` | — (SQLite, additif) | appliquée au démarrage du paquet | — | 2 `ADD COLUMN` |

Compatibilité beta.1 ↔ serveur beta.2 : 100000 supprime `create_team_invite_pack`, `revoke_team_invite_pack`, `my_team_pack_groups`,
`invite_link_is_team`. La beta.1 tolère l'absence des deux derniers (liste vide, drapeau omis) ; créer/révoquer un pack échoue avec
une erreur dans la beta.1 (staff seulement) : acceptable, à savoir. Ordre de déploiement à écrire : Edge Functions
(`redeem-invite`, `redeem-invite-link`) et Worker du site avec la migration.

## BLOQUANT

| # | Écran / flux | Taille | Problème | Capture | Gravité |
|---|---|---|---|---|---|
| B1 | `npm run lint` | — | EXIT 1 (`site/src/pages/shell.mjs:86`). `scripts/release.ps1` lance lint avant toute build : la release s'arrête. Fichier du site, correction d'une ligne | — | BLOQUANT |
| ✅ B2 | Sessions d'équipe › bandeau « session en direct » d'une session **non planifiée** | toutes | Le lien mène à `#/team-session/null` (« Aucune session d'équipe trouvée ») : `src/pages/TeamSessions/TeamSessionsPage.tsx:228` construit l'URL avec `x.calendarEventId` (null sans créneau) au lieu de `teamSessionPageHref(x)` (`sessionLinks.ts`, déjà utilisé par `TeamSessionBanner`). C'est précisément la correction annoncée pour la beta.2 | `flows/f6-live-unplanned-clicked-1440-obsidian.png` | ✅ corrigé 10/12 : `teamSessionPageHref(x)` ; test garde `teamSessionLinks.test.ts` (aucune adresse de session construite à la main depuis `calendarEventId`) |
| ✅ B3 | Lien d'invitation de groupe | — | En refonte, mais l'app actuelle contient `GroupInviteLinkPanel.tsx` et ses appels IPC vers des fonctions qui n'existeront qu'avec 20261211100000. Ne pas livrer la beta.2 avec ce panneau visible sans la migration correspondante : soit attendre la refonte, soit masquer le panneau. À trancher par le Chief | — | BLOQUANT (périmètre) |

## IMPORTANT

### Flux (DevAdmin, Labo, sessions non planifiées)

| # | Écran / flux | Problème | Capture |
|---|---|---|---|
| ✅ I1 | DevAdmin › vue joueur | La carte « Mon bien-être » (check-in et historique) s'affiche, formulaire actif : seul l'onglet Bien-être de Management est remplacé par le message « non accessible » (`ManagementPage.tsx:140`) ; `src/pages/Management/MySpaceTab.tsx:66` monte `WellbeingPanel` sans test DevAdmin. Pas de fuite (le serveur n'a plus de branche DevAdmin dans `can_read_wellbeing`, la carte lit le bien-être de l'admin lui-même et l'écriture est refusée), mais la décision dit « pas d'accès au bien-être » : il faut le message | `flows/f2-joueur-1440-obsidian.png` |
| ✅ I2 | DevAdmin › fin des 2 h | `electron/main/cloud/devadmin.ts:12` ne fait que comparer `expiresAt` : ni minuteur ni `broadcast()`. À l'expiration, le verrou réseau tombe sans bruit alors que le bandeau (`DevAdminBanner.tsx:28`) et le verrou des boutons du preload (`preload/index.ts:1064`) restent : l'écran dit « essai à blanc » alors que les requêtes ne sont plus filtrées par l'app (le serveur, lui, refuse toujours : vue expirée) | code |
| ✅ I3 | Sessions d'essai (Trials) | `src/components/Trials/TrialSessionsTab.tsx:57-58` : `/team-session/null/player/…` pour une session sans créneau ; le type `calendarEventId: string` (`teamSessionHistory.ts:191`, `trialSessionsCore.ts:51`) masque le null | ✅ corrigé 10/12 : `sessionSheetPath` passe par `playerSheetHref` (par id sans créneau, `eventDeleted` suivi) ; `calendarEventId` vaut '' sans créneau, documenté ; test |
| I4 | Paramètres › Confidentialité › « Mes coéquipiers peuvent détecter mes erreurs » | ✅ **Corrigé (Front, 10/12)** : couper demande confirmation (« Couper et effacer »), réactiver passe direct. Couper l'interrupteur efface toutes les détections, sans confirmation ni retour possible (`src/components/Settings/GroupSharingCard.tsx:44`, `:99-102`) | `flows/f5/5-parametres-obsidian-1440.png` |
| I5 | Management › Mon espace › Check-in rapide | ✅ **Corrigé (Front, 10/12)** : jauges en flex-wrap sur la largeur de la carte, placeholder raccourci (le libellé dit déjà « facultatif »). 1440 : « 3/5 » chevauche « Humeur », « À fond » chevauche « Tilté » (`src/pages/Coaching/WellbeingSection.tsx:113`, `sm:grid-cols-3` dans une colonne étroite). Vrai joueur aussi | `flows/f2b-player-myspace-1440-obsidian.png` |

### Écrans (balayage)

| # | Écran | Taille / thème | Problème | Capture |
|---|---|---|---|---|
| I6 | Statistiques › Analyse (8 sections) | toutes / les deux | ✅ **Corrigé (Front, 10/12)** : `FramedTabs` (8 onglets sur une ligne à 1024), CSS `.st-tab` supprimée. Onglets de section encore en **pilules** (`border-radius: 999px`) : décision 10/12 « onglets encadrés partout » non appliquée sur cet écran (`src/pages/DetailedStats/StatsSections.tsx:51-56`, `StatsSections.css:58-69`) | `sweep/obsidian/stats-tab-semaine-1440.png` |
| I7 | Aide › Les pages | toutes / les deux | Les pastilles numérotées couvrent les titres de la capture annotée (② sur « RANG SOLOQ », ③ sur « EMPREINTE », ① sur « Défaite ») ; ⑤ dépasse sous sa zone (`src/pages/Help/AnnotatedShot.tsx:53`, zones `helpZones.json`). Vu à l'œil. ✅ corrigé 10/12 : chaque pastille est posée sur un endroit vide de la capture, sur le cadre de sa zone (`.harness/_helpbadges.mjs`, champs `bx`/`by`), cadres élargis de 5 px, 23 captures vérifiées dans les deux palettes | `sweep/obsidian/help-1440.png` |
| I8 | Aide › Le cycle | toutes / les deux | Même défaut : ① sur « Rétrospection », ④ sur le bouton (« 4uivant ») ✅ corrigé 10/12 (même correctif ; la zone ④ couvre Précédent + Suivant, pastille à gauche) | `sweep/obsidian/help--le-cycle-1920.png` |
| I9 | Paramètres › Vidéos (YouTube auto) | toutes / les deux | ✅ **Corrigé (Front, 10/12)** : `ChoiceRail` (contrôle à choix unique de la page Paramètres). Visibilité et Son en pilules à choix unique (`AutoYoutubeUploadSection.tsx:61-63`) | `sweep/obsidian/settings-section-videos-1440.png` |
| I10 | Paramètres › Enregistrement (micro) | toutes / les deux | ✅ **Corrigé (Front, 10/12)** : `ChoiceRail`. Intensité Léger / Moyen / Fort en pilules (`MicProcessingSection.tsx:44-46`) | `sweep/obsidian/settings-section-enregistrement-1440.png` |
| I11 | Paramètres › Enregistrement | 1440 / les deux | ✅ **Corrigé (Front, 10/12)** : inputs clavier/souris dans leur propre carte sous « Rôle principal » ; colonnes 660 / 673 px (1440), 624 / 624 (1920). Colonnes inégales (gauche jusqu'à y≈508, droite y≈784) : vide ≈ 560×280 | idem |
| I12 | Paramètres › Notifications | 1024-1920 / les deux | ✅ **Corrigé (Front, 10/12)** : types sur toute la largeur, heures calmes + bouton sur une ligne en bas de la carte. « Heures calmes » s'arrête à y≈440 contre y≈780 : vide ≈ 350×350 | `sweep/obsidian/settings-section-notifications-1440.png` |
| ✅ I13 | Fiches matchup | 1024-1920 / les deux | Colonne « Mes champions + Builds » courte : vide 256×272 (1440), 256×448 (1920) (`MatchupsPage.tsx`). **Corrigé 10/12** : colonne pleine hauteur, la liste des builds prend le reste et finit sur une tuile « Nouveau build de runes » (ouvre l'éditeur) ; écart mesuré 0 px aux 3 tailles | `sweep/obsidian/matchups-1440.png` |
| I14 | Mon plan › bilan › Rétrospection (`/plan/bilan`) | toutes / Latte surtout | Trois grandes zones de texte vides : formulaire générique, contraire à la décision 10/12 sur les formulaires (`PersonalReviewPage.tsx`) | `sweep/latte/plan-bilan-1024.png` |

### Tests et livraison

| # | Sujet | Problème |
|---|---|---|
| ✅ I15 | PGlite | 4 anciens scripts ne vérifient plus rien (voir ci-dessus) : ajouter `email_confirmed_at` au bouchon `auth.users` de `scripts/lib/pgliteSupabase.mjs` |
| I16 | Prod | `20261210234700_team_rofl_purge_on` non appliquée alors que la politique 0.6 promet la purge des replays (voir tableau des migrations) |
| I17 | Politique de confidentialité | Le texte de l'app et du site contient déjà la ligne « Accès de l'administrateur » **sous l'en-tête 0.6** : c'est un changement important, il faut une 0.7 annoncée (voir § Politique) |

## MINEUR (regroupés)

- ✅ **DevAdmin** : colonne « Humeur » du tableau staff affichée vide (« — ») sans explication (`StaffDashboardSection.tsx:102,131`) ; `DevAdminBanner.tsx:40` bascule sans `catch` ni toast ; `MfaGate.tsx:45-46` affiche « Code incorrect » pour toute erreur, réseau compris ; la déconnexion (`POST /auth/v1/logout`) est bloquée par le verrou pendant la vue (`devadminCore.ts:124-128`), session serveur non révoquée ; page DevAdmin ≈ 400 px vides avec peu de groupes, libellé du bouton désactivé presque illisible (`flows/f2-page-1440-obsidian.png`).
- ✅ **Fiche matchup** (corrigé 10/12, captures `.harness/_matchupaudit1012.mjs` 42/42) : liste des sorts encore ouverte avec la paire (`IconText.tsx:132`, choix du Chief à confirmer) ; « Terminé » à 4 sorts sans liste affichée (`IconText.tsx:157-159,185`) ; ≈ 300 px vides sous « L'essentiel » à 1440 ; l'éditeur de variante propose tous les champions et toutes les lanes (`RunePageEditor.tsx:150-156`) ; bande vide 1200×288 / 1680×544 sous les cartes de l'éditeur (1440 / 1920) ; Équipe : cadre pleine hauteur pour 3 cartes (en partie harnais). → Sorts : la liste se ferme dès la paire choisie, « + Alternative » la rouvre, plus de bouton à 4 sorts (× retire) ; vides de l'éditeur : dès 1280 px chaque étape remplit la hauteur (zones de notes extensibles, « Phase de lane » sous les deux cartes de « L'essentiel »), bande mesurée ≤ 16 px ; éditeur de variante : champion et lane fixés par le matchup, plus de choix affiché ; Équipe : le cadre suit son contenu.
- ✅ **Champion Pool multi-rôle** (11/12) : l'en-tête du créneau garde la place de « Changer » et « Hors rôle » passe sur la ligne des compteurs, qui tient sur 2 lignes au lieu d'être coupée à 1024. Les rôles ajoutés à la main sont une préférence synchronisée (`UserPreference poolRoles`, `electron/main/poolRolesStore.ts`) : l'auto-fill les lit lui-même, d'où qu'il soit lancé, avec les rôles qui ont déjà des entrées dans le pool ; l'ancien localStorage de ce PC y est versé ; le web garde le localStorage. ~~**Limite** : le rôle ajouté n'est pas vu par les autres membres du staff.~~ **Levée (11/12)** : le rôle ajouté est partagé avec le groupe par compte Riot (`puuid:` sinon `riot:nom#tag`), table `group_pool_roles` (migration `20261211130000_group_pool_roles.sql` + rollback, **non appliquée** ; lecture : membres du groupe ; écriture : staff seulement, via `set_group_pool_roles`, 300 lignes max par groupe) ; Champion Pool, Draft Sim et l'auto-fill (desktop, web) le lisent sur chaque PC du staff ; la préférence personnelle reste le repli tant que la migration n'est pas appliquée. PGlite `scripts/test-group-pool-roles.mjs` 38/38. Au passage, le menu du créneau Support débordait à droite de la fenêtre : il s'ouvre maintenant vers la gauche. Captures `pool-roles-1112` 40/40.
- ✅ **Labo d'équipe** (11/12) : l'interrupteur a sa propre section titrée « Labo d'équipe · pour tous tes groupes », avant les groupes ; un seul libellé partout : « Détectée par un coéquipier (Nyra) ». Captures `peer-1112` 38/38.
- ✅ **Sessions non planifiées** (10/12) : « Faire la review » masqué sans créneau **confirmé voulu** (la review finale vit sur la page du créneau ; `listPendingFinalReviews` écarte déjà les sessions sans créneau) ; `getMatch` prend la plateforme de l'id de partie (`platformOfMatchId`) ; `validateDOMNesting` corrigé (ligne d'en-tête des stats collectives en `<div>`) ; page par id : `py-4` en trop retiré, dépassement 42 → 10 px à 1024, 6 → 0 à 1440, 0 à 1920. **Reste 10 px à 1024** (30 px sur la page du créneau, mêmes données) : vue historique partagée, il faudrait un panneau à défilement interne (Front).
- **Pilules restantes** : ✅ *(Front 10/12 : `SessionReplays` ×2 et `DetectedMistakesDialog` → `FramedTabs`, `ItemSlotPicker` → `ChoiceRail` comme le filtre voisin ; `LftPopups` = étiquettes à cocher, gardées ; `MomentsTab` choix multiple et coexistence `ChoiceRail` / `FramedTabs` : à trancher par le Chief.)*  filtres Moment de Sessions › À revoir (`MomentsTab.tsx:136-145`, choix multiple : à trancher) ; dialogues `SessionReplays.tsx:202,215`, `ItemSlotPicker.tsx:88`, `DetectedMistakesDialog.tsx:183`, `LftPopups.tsx:220`. Deux styles « encadrés » coexistent : `ChoiceRail` (fond doré plein, `game-controls.css:53-69`) et `FramedTabs` (fond `raised`).
- **Aide** : le cadre de la zone ⑤ coupe « Labo d'erreurs ». ✅ corrigé 10/12 (cadres élargis de 5 px).
- **Textes coupés** : ✅ *(Front 10/12 : sous-titres `TeamSectionHeader`, Sessions d'équipe à 1024 et Focus du Tableau de bord sur 2 lignes. Mon plan › Mon bilan laissé à sa session.)*  Mon plan › Mon bilan (« CS / Pathing jungler ·… », colonnes étirées avec intérieur vide jusqu'à 512×384) ; sous-titres des en-têtes de section à 1024 (`TeamSectionHeader`) ; Sessions d'équipe à 1024 (« vs Karmine Acad… ») ; Tableau de bord 1440 (« Focus : ton coach te fait travailler Gesti… »).
- ✅ **Stats collectives** (11/12) : « Winrate ensemble » deux fois plus large que les autres KPI (1440, 1920) · **corrigé** : 5 colonnes égales. Récap sans vide visible dans les 72 captures `audit-1012-stats` (le point « vides de Stats collectives › Récap » du harnais ne se reproduit pas).
- **Revue (`#/review`)** : ✅ *(Front 10/12 : titre « Revue » + sous-titre, comme Historique.)*  pas de titre de page (le vide dessous vient des données du harnais).
- **Lobby › Roster 1024** : le panneau dépasse de 17 px sous `overflow-x-hidden`, l'aura de droite est coupée. Déjà là en beta.1 ; cartes verrouillées : pour information.
- **Paquet** : renderer à 3 079 ko (+357 ko).
- *(harnais)* : Planning › Tournois et Lobby › Salle des trophées vides ; DevAdmin charge sans fin (mock `accessIsAdmin` → `null`) ; vides de Mon plan › Objectifs du coach, Profil › Trophées, Stats collectives › Récap ; icônes d'objets manquantes dans l'onglet Build.

## Politique de confidentialité : ce que la beta.2 change, et proposition 0.7

### Lignes déjà modifiées (non commitées) dans `src/legal/privacy.{fr,en}.md` et `site/src/legal/{confidentialite,privacy}.html`

| § | Avant (0.6) | Maintenant |
|---|---|---|
| 5 | « **Groupes créés par un lien d'équipe (bêta).** Le compte de l'équipe Ascend qui a créé le groupe en reste membre… analyste par défaut… » | Remplacée par « **Accès de l'administrateur (bêta).** … lecture seule ; chaque accès est journalisé … sans jamais voir vos données de bien-être … Le journal des accès (groupe, rôle, date et heure) est conservé 12 mois … » (conforme à la migration : purge à chaque ouverture, `interval '12 months'`) |
| en-tête, § 11 | « Version 0.6 · 10 décembre 2026 » | **inchangé** : il faut passer en 0.7 |

### Lignes que les brouillons beta.2 changent encore (`docs/notes/BROUILLON_CONFIDENTIALITE_LABO_EQUIPE_11-12.md`, revue Cyber OK)

1. § 3, liste : nouvelle ligne « **Labo d'équipe** : vos erreurs dans les parties jouées à au moins 5 joueurs du roster… », dont la détection par l'app d'un coéquipier (erreurs automatiques seulement, jamais notes ni vidéo, marquées « détectée par un coéquipier »).
2. § 3, après « Base légale » : nouveau paragraphe 6.1.f pour les détections des coéquipiers, opposition immédiate par l'interrupteur de Paramètres › Confidentialité.
3. § 5, ligne « Vos coéquipiers » : « jamais vos reviews personnelles » devient « … sauf dans le Labo d'équipe : vos erreurs des parties jouées à au moins 5 joueurs du roster, sans notes… ».
4. § 5, nouvelle ligne « **Le Labo d'équipe** » (qui le voit ; seul le joueur corrige ou retire ce qu'un coéquipier a détecté).
5. § 7, nouvelle ligne « Labo d'équipe : 120 jours après la partie… », effacement au refus et au départ de l'expéditeur.

### Manques relevés pendant l'audit (à ajouter à la 0.7)

6. ✅ § 7 : le journal d'accès de l'administrateur (12 mois) n'apparaît qu'au § 5 ; l'ajouter à la liste des durées.
7. ✅ § 3, « Adresse e-mail » : seule la connexion par code est citée. Les comptes créés par un lien d'invitation (unique, et bientôt de groupe) ont un **mot de passe** (géré par Supabase Auth). Préexistant depuis le lien unique ; à écrire maintenant (et à recaler sur la refonte du lien).
8. ✅ Préexistant : l'empreinte d'IP (`ip_hash`, sha256) des pages d'invitation et des demandes d'accès (limitation des abus) n'est pas mentionnée.
9. ✅ Lien de groupe (comptes non confirmés supprimés après 24 h, places) : **en refonte**, texte à écrire après la refonte.
10. Purge des replays d'équipe : la politique promet 30 jours au plus, la migration `_on` n'est pas en prod (I16).

### Proposition 0.7

- En-tête : « Version 0.7 · mise à jour le <date de publication> 2026 · s'applique à l'application de bureau, à l'app web et à ce site ».
- Contenu : lignes 1 à 5 du brouillon Labo + ligne « Accès de l'administrateur » déjà en place + 6 et 7 (et 8 si l'utilisateur le veut). La ligne du lien de groupe (9) attend la refonte : soit 0.7 sans elle et 0.8 avec la refonte, soit 0.7 publiée avec la refonte.
- § 11 : « La version 0.7 en est un : elle sera annoncée dans l'app à la première ouverture qui suit sa publication. » Je n'ai trouvé dans `src/` aucun mécanisme qui compare une version de la politique pour l'annoncer : à confirmer (notes de version ?) avant de promettre l'annonce.
- Les quatre fichiers (`src/legal/privacy.fr.md`, `privacy.en.md`, `site/src/legal/confidentialite.html`, `privacy.html`) doivent porter la même version.

### Suivi 11/12 (session Accès : lien d'équipe refait, rangées cochées ✅)

- **B3** : `GroupInviteLinkPanel` et ses appels (IPC `collab:group-link-*`, preload, API web, `collabCore`) supprimés. Remplacé par le lien d'équipe admin (DECISIONS 10/12, dernière ligne) : onglet DevAdmin › « Liens d'équipe », migration 20261211100000 refaite (non appliquée), PGlite 94/94.
- **I1** : Mon espace › « Mon bien-être » affiche « non accessible » pendant une vue DevAdmin (`MySpaceTab.tsx`), plus de formulaire.
- **I2** : `devadmin.ts` arme un minuteur sur `expiresAt` : à l'échéance, la vue est fermée et diffusée ; le bandeau se ferme avec un toast « La vue DevAdmin a pris fin ».
- **I15** : `email_confirmed_at` ajouté au bouchon `auth.users` (`pgliteSupabase.mjs`) ; `test-access-requests`, `test-backups-quota`, `test-incident-hardening`, `test-realtime-shared-publication` repassent.
- **Mineurs DevAdmin** : colonne Humeur avec une aide « non accessible à l'administrateur » ; bascule de rôle avec `catch` + toast ; MFA : « code incorrect » seulement pour un code refusé, sinon « le serveur ne répond pas » ; déconnexion autorisée par le verrou (`/auth/v1/logout`) et la vue fermée côté serveur avant (`cloud:sign-out`, `sign-out-everywhere`) ; page : panneaux à hauteur de contenu en ≥ xl (plus de 400 px vides), libellé du bouton désactivé lisible ; harnais : `accessIsAdmin` → `null` ne charge plus sans fin.
- **Politique 6-9** (les quatre fichiers, version inchangée : la 0.7 reste au Chief) : durée du journal admin (12 mois) en § 7 ; e-mail : connexion par mot de passe pour un compte de lien ; ligne mot de passe dans la copie de l'app ; empreinte d'IP des invitations ; ligne du lien d'équipe (rôle, owner, vue admin) et suppression à 24 h. Empreinte d'IP des invitations : conservée 30 jours (purge `20261211140000`, OFF, + `_on` `20261211140100`, rollbacks, PGlite `test-invite-attempts-purge` 15/15), ligne de durée dans les quatre fichiers.

## Ce qui marche

- Paquet complet (toutes les dépendances surveillées), démarrage propre avec un profil vierge, migrations locales OK.
- Typecheck, i18n, 4 502 tests unitaires, 2 308 contrôles PGlite, web build.
- Migrations DevAdmin et Labo : rollback et test chacun, retours Cyber (DA1-DA3, TL1-TL4) intégrés, rien en prod.
- **Aucun scroll de page** sur les 492 captures (le 3 px de `#/planning` vient de l'enveloppe du harnais ; la vraie page est à 0), pas de scroll horizontal.
- Cartes du Lobby et calendrier du Planning **inchangés** : `git diff d8ad2c8d` vide sur leurs fichiers, identiques à l'œil.
- Mon plan : « Mon bilan » juste après « Focus & expériences ».
- DevAdmin : MFA avant les groupes, bascule coach / analyste / joueur / manager, bandeau sur une ligne, message « non accessible » sur l'onglet Bien-être, toast « Essai à blanc », « Quitter la vue ».
- Fiche matchup en page pleine : « + », « ou », 4 sorts max, variantes de runes.
- Champion Pool multi-rôle (« Hors rôle », pools par rôle, Draft Sim et auto-fill suivent).
- Labo d'équipe : « Détectée par un coéquipier (nom) », gravité modifiable, retrait, interrupteur et texte FR.
- Fiche joueur d'une session non planifiée (lien « Stats indiv », joueur suivant, `?game=2`).
- Thème Latte sans défaut propre.

## Limites de cette revue

- Lien d'invitation de groupe : en refonte, non audité (les captures `flows/f1-*` datent d'avant la consigne, à ignorer).
- Verrous « essai à blanc » du preload et réseau absents du harnais : jugés sur le code.
- DA3 (trigger sur `storage.objects`) n'a été testé que dans PGlite, comme le note Cyber.
- Pas de test réel Defender, pas de build signé, pas de `npm audit` relancé.

## Vérification finale beta.2 (11/12/2026)

> Relecture seulement, rien corrigé, rien commité. Base : HEAD `06bc2f9d` + 743 entrées non commitées. Captures :
> `docs/audits/beta2/recheck/` (lignes cochées, 21 écrans × 3 tailles × 2 palettes + parcours) et `docs/audits/beta2/teamlink/`
> (lien d'équipe admin ; `teamlink/recheck/` après le correctif `/invite`).

**Verdict : la beta.2 ne part pas tant que la politique de confidentialité n'est pas en 0.7 avec le Labo d'équipe.** Tout le reste
tient ou peut suivre : vérifications automatiques vertes, paquet complet, lien d'équipe admin sain côté serveur, `/invite` corrigé.

### Vérifications automatiques

| Commande | Résultat |
|---|---|
| `npm run typecheck` (4 tsconfig) | ✅ EXIT 0 |
| `npm run lint` | ✅ EXIT 0, **0 erreur**, 2 avertissements (B1 tient) |
| `npm run check:i18n` | ✅ 11 369 clés, fr/en synchronisées |
| `npx vitest run` | ✅ 427 fichiers, **4 509 / 4 509** |
| PGlite (les **53** scripts) | ✅ **2 505 PASS, 0 FAIL**, tous EXIT 0 (I15 tient : les 4 anciens scripts repassent) ; group-invite-links 113, group-link-purge 22, group-pool-roles 38, invite-attempts-purge 15, devadmin-view 53, team-lab-peer 87 |
| `npm run web:build` / `npm run site:build` | ✅ / ✅ (le bouton de téléchargement du site pointe encore sur 2.0.0-beta.1) |
| `npm run build` | ✅ ; renderer 3 090 ko |
| `electron-builder --dir` (scratchpad) | ✅, aucun « cannot find path for dependency » ; `app.asar` : `prisma-client` 21, `@supabase/auth-js` 77, `@supabase/realtime-js` 52, `js-yaml` 37, `fs-extra` 42, `node-gyp-build` 8, `rune_page_variants` ; déballés : `prisma-client` (query engine), `uiohook-napi`, `ffmpeg-static`, `onnxruntime-node` |
| Démarrage du paquet, `NEXUSMIND_USER_DATA` vierge | ✅ accueil affiché, **0 erreur console** (CDP) |

`package.json` est toujours en **2.0.0-beta.1** : à monter avec `package-lock.json` avant le commit de release.

### Migrations depuis la première passe

Prod (`list_migrations`, lecture seule) : inchangée, dernière `20261210151227 scouting_purge_on` ; **aucune** des migrations ci-dessous
n'est appliquée. Aucun préfixe en double.

| Ordre | Migration | Rollback | PGlite | Remarque |
|---|---|---|---|---|
| 1 | `20261211100000_group_invite_links` (**refaite** : lien d'équipe admin) | ✅ | ✅ 113/113 | aussi rejouée par devadmin-view, group-link-purge, group-pool-roles, team-lab-peer |
| 2 | `20261211100100_devadmin_view` | ✅ | ✅ 53/53 | relancé sur la 100000 refaite : vert |
| 3 | `20261211100200_group_link_unconfirmed_purge` (refaite : purge toutes les heures, TA2) | ✅ | ✅ 22/22 | |
| 4 | `20261211100300_group_link_unconfirmed_purge_on` | ✅ | ✅ (même script) | |
| 5 | `20261211120000_team_lab_peer_detection` | ✅ | ✅ 87/87 | |
| 6 | `20261211130000_group_pool_roles` (**nouvelle**) | ✅ | ✅ 38/38 | Cyber OK |
| 7 | `20261211140000_invite_attempts_purge` (**nouvelle**) | ✅ | ✅ 15/15 | Cyber OK |
| 8 | `20261211140100_invite_attempts_purge_on` (**nouvelle**) | ✅ | ✅ (même script) | la politique annonce « 30 jours » : à appliquer avec la release |

**I16 toujours ouvert** : `20261210234700_team_rofl_purge_on` n'est toujours pas en prod.

### Lignes du rapport, rejouées

| Ligne | Verdict | Comment vérifié |
|---|---|---|
| B1 lint | ✅ TIENT | lint EXIT 0 |
| B2 lien `null` | ✅ TIENT | `TeamSessionsPage.tsx:228` passe par `teamSessionPageHref` ; bandeau en direct → `#/team-sessions/s-unpl` (`recheck/b2-live-unplanned-*`) |
| B3 lien de groupe | ✅ TIENT | `GroupInviteLinkPanel` et `collab:group-link-*` supprimés ; remplacés par le lien d'équipe admin (ci-dessous) |
| I1 DevAdmin bien-être (vue joueur) | ✅ TIENT | Mon espace : message « non accessible », pas de formulaire (`recheck/i1-*`) |
| I2 fin des 2 h | ✅ TIENT | minuteur + `broadcast` (`devadmin.ts:21-30`), bandeau fermé avec toast, preload suit |
| I3 liens des Essais | ✅ TIENT | `TrialSessionsTab.tsx:58` → `playerSheetHref` |
| I4 refus de la détection | ✅ TIENT | confirmation « Couper et effacer » (`recheck/i4-peer-confirm-*`) |
| I5 Check-in rapide | ✅ TIENT | 0 chevauchement à 1024 / 1440 / 1920 |
| I6 onglets Stats | ✅ TIENT | `FramedTabs`, une ligne à 1024 |
| I7 / I8 Aide | ✅ TIENT | pastilles hors des titres (vu au zoom) |
| I9 / I10 pilules Paramètres | ✅ TIENT | `ChoiceRail` encadré |
| I11 / I12 colonnes Paramètres | ✅ TIENT | bas des colonnes à ≈ 660 / 672 px ; Notifications sans vide |
| I13 Fiches matchup | ✅ TIENT | colonne pleine hauteur |
| **I14 `/plan/bilan` Rétrospection** | ❌ NON CORRIGÉ | `PersonalReviewPage.tsx` identique à HEAD ; 3 grandes zones de texte vides (`recheck/latte/plan-bilan-1024.png`). Relève de la revue UX des formulaires (audit + proposition avant le code) : peut suivre |
| I15 PGlite | ✅ TIENT | 53/53 scripts verts |
| **I16 purge des replays** | ❌ OUVERT | migration `_on` toujours absente de la prod |
| **I17 politique** | ❌ NON CORRIGÉ | voir ci-dessous |
| MINEUR DevAdmin, fiche matchup, Champion Pool, Labo, Stats collectives, Revue, Aide ⑤ | ✅ TIENT | captures `recheck/da-*`, `matchups-*`, `coaching-tab-pool-*`, `team-lab-*`, `team-1440`, `review-1440`, `help-1440` |
| MINEUR sessions non planifiées | ◐ PARTIEL | encore 10 px de dépassement à 1024 dans `[data-scroll-root]` |
| MINEUR pilules | ◐ PARTIEL | `MomentsTab.tsx:137,145` (choix multiple) : décision du Chief toujours ouverte |
| MINEUR textes coupés | ◐ PARTIEL | Mon bilan (« CS / Pathing jungler ·… », colonnes à intérieur vide) ; sous-titres `TeamSection.tsx:39` à 1024 |

Nouveaux MINEUR (beta.2) : sous-titre de l'Aide et étape « Enregistre… » coupés à 1024 (`HelpPage.tsx:248,291`) ; Sessions d'équipe
1024 : « 1 scrim · 1 tournoi · 1 flex · 1… » (`HistoryTab.tsx:73`) et « Coach ExCiiD · review fait… » (`:351`) ; fiche matchup 1920 :
zone « Phase de lane » ≈ 1600×500 vide (formulaire générique, même famille que I14) ; Fiches matchup 1920 : tuile « Nouveau build de
runes » ≈ 430 px de haut, vide ; page DevAdmin 1440 : ≈ 450 px vides sous les panneaux ; capture Aide › Tableau de bord antérieure à
la correction du « Focus… » (texte encore coupé dans l'image). Pas de scroll de page ailleurs ; Lobby et calendrier sans diff depuis
`d8ad2c8d`.

### Lien d'équipe admin (refonte, revue Cyber TA1-TA3)

| Point | Verdict | Détail |
|---|---|---|
| Création par un admin avec MFA | ✅ | `team_link_admin_ok` exige admin + `aal2` ; équipe neuve et vide, l'admin n'en est jamais membre ; 10 liens / admin / 24 h |
| Durée | ✅ | 3, 5 ou 7 jours, 7 par défaut, bornée côté serveur et IPC ; renouveler, révoquer (avec confirmation) |
| Inscription, rôle, plafonds | ✅ serveur | Worker → `redeem-invite-link` → `claim_group_invite_link` transmet le rôle ; plafonds 5 titulaires / 7 joueurs / 3 staff revérifiés sous verrou ; rôles pleins grisés « complet » ; liaison à la confirmation de l'e-mail dans les 24 h |
| Règles d'owner | ✅ | premier coach confirmé = owner ; sans coach, owner provisoire par rang (manager, analyste, joueur) ; transfert vers n'importe quel membre ; un départ libère la place (TA3) ; purge toutes les heures (TA2) |
| Admin : owner / retrait de place | ✅ | `admin_team_link_set_owner`, `admin_team_link_remove_seat` : `aal2`, confirmation, journalisés ; la liste montre noms, rôles et owner (TA1) |
| Restes de l'ancienne version | ✅ | rien dans `src/`, `electron/`, `site/src/`, locales |
| Page `/invite` | ✅ après correctif | **avant** : `.invite-form` / `.invite-roles { display: grid }` annulaient `hidden`, formulaire visible même « lien expiré » (`teamlink/invite-expired-390.png`). **Après** (`layout.css:172`, `.invite [hidden] { display: none !important }`, site reconstruit) : un seul état visible dans les 10 cas (ouvert, partiel, rôle complet, sans rôle, e-mail invalide, compte existant, complet, expiré, invalide, lien individuel), à 1440 et 390 (`teamlink/recheck/`) |

Constats restants :
- **IMPORTANT** : quelqu'un qui a déjà un compte Ascend ne peut pas rejoindre une équipe par le lien. `account_exists` libère la place et répond « connecte-toi dans l'app », sans moyen de prendre la place (`redeem-invite-link/index.ts:93-101`, `invite.js:68`). Les joueurs déjà inscrits doivent alors être invités autrement (code de groupe).
- **IMPORTANT** : DevAdmin › Liens d'équipe : la carte d'équipe s'étire à la hauteur de sa voisine, grand vide (`TeamLinksTab.tsx:126`).
- MINEUR : lien d'équipe complet → « lien déjà utilisé… connecte-toi » au lieu de « équipe complète » (`invite.mjs:24`) ; plafond global de 50 places / 24 h annoncé comme « rôle complet » ; boutons radio natifs gris (`.invite-role input`) ; titre « lien personnel » sans mention de l'équipe ; bouton « Owner » ambigu (`TeamLinksTab.tsx:169`) ; « Nouveau lien » sans confirmation alors qu'il désactive l'ancien ; une place en attente ne peut pas être retirée depuis l'UI ; démo publique compilée périmée (`collabMyTeamPackGroups`) et commentaires obsolètes (`GroupsSection.tsx:111`, `teamLinkCore.ts:9`).

### Politique de confidentialité : diff final (BLOQUANT)

Les 4 fichiers (`src/legal/privacy.fr.md`, `privacy.en.md`, `site/src/legal/confidentialite.html`, `privacy.html`) portent les mêmes
changements, et sont tous encore en **« Version 0.6 · 10 décembre 2026 »** (§ 11 dit toujours « La version 0.6 en est un »).

Lignes changées par rapport à la 0.6 publiée :
1. § 3 « Adresse e-mail » : + « ou par mot de passe pour un compte créé avec un lien d'invitation (l'adresse est alors confirmée par un code) ».
2. § 3 nouvelle ligne « **Mot de passe** (stocké uniquement sous forme hachée) ».
3. § 3 nouvelle ligne « **Empreinte chiffrée de votre adresse IP** » : au-delà de 10 essais refusés en une heure, blocage d'une heure ; conservée 30 jours. Conforme au code (`MAX_FAILS_PER_HOUR = 10`, purge 30 jours de 20261211140000, **active seulement avec 140100**).
4. § 3 nouvelle ligne « **Rôle choisi à l'inscription par le lien d'une équipe** », owner = premier coach, owner provisoire par rang, ce que voit l'administrateur (noms, rôles, owner, places).
5. § 5 : la ligne « Groupes créés par un lien d'équipe (bêta) … analyste par défaut » est remplacée par « **Accès de l'administrateur (bêta)** » (lecture seule, journalisé, jamais le bien-être, journal 12 mois).
6. § 7 nouvelles durées : compte de lien jamais confirmé supprimé après 24 h ; journal d'accès admin 12 mois ; empreinte IP 30 jours.

**Manque encore (bloquant)** : rien sur le **Labo d'équipe** ni sur la détection par les coéquipiers (0 occurrence dans les 4 fichiers),
alors que la beta.2 livre une fonction où l'app d'un joueur traite et envoie les erreurs d'un autre (base 6.1.f, condition de la revue
Cyber et de la décision du 10/12). Les 5 textes du brouillon `docs/notes/BROUILLON_CONFIDENTIALITE_LABO_EQUIPE_11-12.md` sont à
reporter (§ 3 ligne Labo, § 3 base légale 6.1.f, § 5 « Vos coéquipiers … sauf dans le Labo d'équipe », § 5 ligne « Le Labo d'équipe »,
§ 7 « 120 jours … »), puis l'en-tête et le § 11 en **0.7** avec la date de publication, dans les 4 fichiers. Toujours aucun mécanisme
trouvé dans `src/` qui annonce une nouvelle version de la politique : la promesse « annoncée dans l'app » reste à tenir (notes de version ?).

### Avant le go

1. Politique 0.7 complète (Labo d'équipe + version + § 11) dans les 4 fichiers. **Bloquant.**
2. Monter la version (2.0.0-beta.2) dans `package.json` et `package-lock.json` ; lien de téléchargement du site.
3. Ordre de mise en prod : migrations 20261211100000 → 140100 (avec les `_on`), Edge Functions `redeem-invite` et `redeem-invite-link`, Worker du site, puis publication ; trancher I16 (`team_rofl_purge_on`).
4. Commit propre, puis `scripts/release.ps1 -NoPublish` depuis le dépôt principal et contrôle de `app.asar` (mémoire release).
5. Peuvent suivre en beta.3 : I14 et la zone « Phase de lane » (revue UX des formulaires), compte existant rejoignant une équipe par lien, carte étirée de Liens d'équipe, MINEUR.
