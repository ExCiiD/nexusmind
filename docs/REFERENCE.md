# Référence — suivi et vision d'Ascend (NexusMind)

**Fichier unique de suivi et de vision, tenu à jour par le Chief** à chaque compte rendu d'un département (décision de l'utilisateur du 26/11/2026). Il remplace `ROADMAP.md`, `RAPPORT_FONCTIONNALITES.md` et le tableau de `PLAN_CHIEF.md` (tous trois archivés dans `docs/archive/`). Les décisions de l'utilisateur sont dans `DECISIONS.md`, celles qu'il a mises en attente dans `DECISIONS_EN_ATTENTE.md`.

_Dernière mise à jour : 26/11/2026. Base : `main` = merge Electron 45 (`21ec218`), dernière version publiée 1.0.0-beta.23. Les statuts ont été revérifiés dans le code et dans git ce jour-là ; « non vérifié » = pas contrôlé._

## 0. État au 11/12/2026 (passation Chief)

- **Publié** : 2.0.0-beta.1 (10/12) puis **2.0.0-beta.2** (11/12), pre-releases GitHub avec auto-update. Build depuis le dépôt principal propre (le worktree `nm-release-41` à jonction perdait des dépendances : voir la mémoire « release from committed clean code »). Contrôle obligatoire de `app.asar` avant publication.
- **Base de production** : toutes les migrations du repo appliquées jusqu'à `20261222100000` (12/12 : évaluation des joueurs `20261220100000`, fin d'essai `20261221100000`, comptes reliés par le staff `20261222100000` + Edge `resolve-staff-linked-account` ; purge Drafter `110400` allumée ; 11/12 : Drafter lien créé avec chaque scrim/tournoi (worker à redéployer avec la release), lots 7 `draft_answers` et 11 `draft_preps`, DevAdmin, structures `group_caps`/`team_link_caps_v2`, Drafter `draft_series` + `_purge` (purge éteinte) + `_context`, puis lots 5/6/9/10 `130000` (déclencheur fin de game, éteint), `130200`, `140000`, `150000`, après revue Cyber) (sauf `20261210234700_team_rofl_purge_on`, avec les replays .rofl ; `20261212130100` allumage du déclencheur, après pg_net + droits sur net + worker déployé). Purges actives : séries Drafter ouvertes 7 jours après l'heure prévue (12/12), rosters adverses 6 mois, scouting 1 mois, comptes non confirmés des liens d'équipe (horaire), tentatives d'invitation 30 jours ; alertes bien-être actives. Hotfix `notification_type_ownership_fix` (10/12).
- **Services** : proxy Riot (route /bracket), bot Discord (carte plein cadre), site asc3nd.app (vitrine v3, politique 0.7 du 11/12), Edge `redeem-invite` v7 / `redeem-invite-link` v3. YouTube : app vérifiée par Google (03/12), quota 100 envois/jour, alerte à 80 % créée. VirusTotal installeur beta.1 : 0/60.
- **v2.0 contient** : Tournois v2, Planning en page, refonte Management, XP staff serveur, MVP d'équipe et cadres partagés, cartes de tournoi, bien-être sur le planning, profil compétitif, Stats collectives v2 (Récap, Parties, Joueurs, Fiche joueur, Objectifs, heatmaps, KPI suivis), sessions d'équipe non planifiées, review envoyée au coach (relais YouTube https), Mon plan en onglets + bilan perso + réévaluation, Fiches matchup (runes, timings, 2e écran, export), affichage des inputs (opt-in), replays .rofl d'équipe (opt-in), micro traité, « Annuler » partout, Aide + tutoriel.
- **beta.2 ajoute** : lien d'équipe créé par l'admin (rôle choisi à l'inscription, 5 titulaires / 7 joueurs / 3 staff, coach owner), DevAdmin « essai à blanc » (MFA, sans bien-être), correctifs inscription, Labo d'équipe sur tout le roster, rôles de pool partagés, correctifs gold nashor/ancestral, heatmaps, Empreinte d'équipe, onglets encadrés, fonds réexportés, Fiches matchup (page d'édition, sorts, variantes, items), nouvelle Aide.
- **Ouvert** : voir `INBOX.md` (11/12) et `DECISIONS_EN_ATTENTE.md`. Sessions gardées : Cyber, revue UX (phase 2 en attente des décisions).
---

## 1. Vision

**Ascend** (ex-NexusMind) : application Windows de coaching et de revue pour joueurs de League of Legends. Local-first (SQLite), avec cloud Supabase (synchronisation, groupes, web app), proxy Riot sur un Cloudflare Worker, et un assistant **entièrement à règles métier** (déterministe, explicable, sans IA payante). Site vitrine asc3nd.app, web app app.asc3nd.app, installeur publié en pré-versions `1.0.0-beta.x` sur GitHub.

**Promesse.** Donner au joueur la boucle hypothèse → pratique → mesure → verdict, pour qu'il apprenne à se diagnostiquer seul ; donner aux équipes (coach, manager, analyste, capitaine) un espace partagé. Aucune information pendant la partie.

**Capacités livrées (beta.23).**
- **Joueur** : sessions à objectifs (38 fondamentaux en 7 familles, session sans fondamental possible), détection de partie et enregistrement de **toutes** les parties, lecteur unique (Record et Review fusionnés), clips et mode clip, partage YouTube (envoi automatique, PKCE) et Discord, review v2, review courte, micro-review de 45 s guidée (46 schémas, fiches Codex), Labo d'erreurs, statistiques, radar des fondamentaux, « Mon plan » (expériences avec verdict), assistant (32 règles), profil (paliers, 27 icônes, titres), 8 thèmes, serveur par compte.
- **Équipe et staff** : groupes avec rôles multiples, Lobby d'équipe (cartes champion et skin détourés), roster lié au puuid, Champion Pool (main, comfort, flex, new, learning), Draft Sim, Scouting par groupe, scrims et Planning, sessions d'équipe automatiques avec historique et réunions transcrites, préparation de session, « Mon espace » et Organisation (manager), espace analyste (Objectifs, Journal des drafts, Dossier adverse), bien-être avec consentement RGPD art. 9, annonces, tâches, essais, bot Discord.
- **Plateforme** : synchronisation multi-appareils (`sync_records`, filtrage explicite par uid), Realtime, web app PWA, invitations (pas d'inscription publique), suppression de compte, sauvegarde cloud manuelle, baseline de migrations rejouable, CSP, Electron 45.4.1 avec fuses.

**Phases à venir.**
- *Court terme* : clé Riot de production (dossier prêt), vérification Google YouTube, mise en production de la migration `team_data_scoped_to_linked_group`, **chantier « bilans »** (roams, ganks, quêtes de rôle : code fait, affichages désactivés, seuils à valider), préparation de la saison 2027.
- *Moyen terme* : suites de la page analyste (go du 26/11), historique des sessions d'équipe (ajouts à choisir), « Phase B » autonomie du joueur (matchups, anti-tilt, bibliothèque de référence, revue croisée), apprentissage du moteur par les corrections des joueurs, repères par rang, notifications push et e-mail, offre freemium (Gratuit / Pro / Team, après approbation de la clé Riot).
- *Fin* : signature des installeurs (à ~300 utilisateurs), passage de pré-version à version 1.0.

**Idées non planifiées** : mini-replay animé sans VOD, micro-review sur mobile, notification « micro-review prête », raccourcis QCM, clip automatique à chaque erreur, contrôle automatique des timers à chaque patch, connaissances par champion, carnet de matchups (à valider vis-à-vis des règles Riot), seuils réglables par le coach, comparaison Labo contre équipe, export CSV/JSON, bilan hebdomadaire par lien public, LLM local pour reformuler (jamais pour décider), comparer son radar à un joueur suivi, profils synchronisés hébergés.

---

## 1 bis. État au 05/12 (sessions rafraîchies après la beta.37)

- **Publié** : v1.0.0-beta.37 (commit `d1ff653`, release GitHub, auto-update). Migrations prod appliquées : `planning_staff_roles`, `tournaments` (jobs pg_cron OFF : `private.tournament_jobs_enabled()` = false), `group_season_peaks`. Edge : `verify-member-puuid` v4, `resolve-guest-puuid` v3 (NFC).
- **Contenu .37** : Lot 25 (planning, rôles staff) ; Lot 26 (tournois, Palmarès en grille, Salle des trophées carrousel + frise, cartes recto/verso de taille unique) ; Lobby (cadre = bordure, aura d'équipe pilotée par scrims et matchs de tournoi, masquable ; onglet « Subs & essais ») ; Sessions d'équipe (pleine largeur, teamfights/skirmishes perdus) ; Stats collectives (crash Objectifs, filtre « Min. du roster ») ; lecteur de replays .rofl + « Garder en vidéo » activés ; peak de saison LFT lu dans le client LoL ; déblocage des liserés/fonds par niveau.
- **En attente de l'utilisateur** : test client réel `prod/TEST_REPLAY_CLIENT_03-12.md` (11 étapes) ; décisions Cyber S3 sur le peak (saison = année UTC ; peak de split possible) ; activer les jobs tournois dans une future migration.
- **Abandonné** : aura électrique (05/12). **Mis de côté** : résumés IA (D8), déplacement d'une tâche vers un autre groupe.
- Toutes les décisions : `DECISIONS.md` (lignes 04/12 et 05/12).

## 2. En cours et bloqué (au 26/11)

| Sujet | Responsable | Statut | Prochaine action |
|---|---|---|---|
| **Chantier « bilans »** : roams (mid, top, ADC, support), ganks, quêtes de rôle, indicateurs de l'assistant. Plan : `moteur/PLAN_MOTEUR_BILANS.md` | Engine → Back-end, Front-end | **Feu vert de l'utilisateur le 26/11.** Phases 0 à 4 faites ; **tous les drapeaux `DETECTOR_SPEC.*.enabled` sont à `false`** ; `ANALYSIS_VERSION` 16 | Valider les seuils A1b/A1c (`DECISIONS_EN_ATTENTE.md`), relire quelques cartes en vidéo, activer mid puis top, puis le reste ; monter `ANALYSIS_VERSION` une seule fois à l'activation |
| Migration `20261126090000_team_data_scoped_to_linked_group` | Back-end, Cyber | **Appliquée en production le 26/11** ; test 22/22 dont staff multi-groupe | Contrôle manuel avec un compte analyste (étape 3 de `prod/MISE_EN_PROD_TEAM_DATA.md`) |
| Page analyste, suites (proposition `PROPOSITION_ANALYSTE.md`) | Graphic → Back-end, Front-end | **« Go » de l'utilisateur le 26/11** ; points 1 à 3 déjà construits, 5 partiel | 5 phases à déléguer, en commençant par le rapport de période et l'extraction de la timeline partagée |
| Historique des sessions d'équipe : 4 ajouts retenus le 26/11 (rappel de review 48 h, recherche par adversaire, tendance, lien Journal des drafts ; `DESIGN_STATE.md` § 15.3) | Graphic puis Front/Back | Aucun construit ; maquette à faire | `DECISIONS.md` 26/11 |
| Clé Riot de production + vérification Google YouTube | Utilisateur | Dossiers prêts (`prod/DEMANDE_CLE_PROD.md`, `prod/GOOGLE_YOUTUBE_VERIFICATION.md`) ; Riot semble déposé (`riot.txt`, 24/11), aucune trace d'approbation ; Google : app OAuth vérifiée (03/12), formulaire de quota YouTube à envoyer | L'utilisateur soumet les formulaires |
| Clé OpenAI | Utilisateur | **Révoquée le 26/11** ; `GH_TOKEN` inutile à supprimer du `.env` | — |
| 2FA GitHub et jeton de publication à portée minimale | Utilisateur | À faire | — |
| Signature payante des installeurs | Utilisateur | Reportée : à reposer vers 300 utilisateurs | — |
| Bug « chargement infini / reconnexion impossible » (corrigé le 19/11) | Utilisateur | Jamais confirmé en réel | Demander si le bug persiste, sinon fermer |
| Optimisation des requêtes en vitesse (scouting en premier) | Back-end, Front-end | Demandée le 24/11, à lancer après le reset du quota Riot (26/11) ; la profondeur par défaut reste la saison complète | Voir `INBOX.md` |
| Saison 2027 | Engine, Back-end | Préparer le mode prudent avant décembre, basculer seulement une fois les valeurs vérifiées | `moteur/engine-reports/2026-11-20-saison-courante-et-saison-2027.md` |

## 3. Backlog technique ouvert (vérifié le 26/11)

| Id | Sujet | Statut réel | Décision |
|---|---|---|---|
| UI-09 | Découpage du renderer par route (`React.lazy`) | **Pas commencé** (0 `lazy`, 0 `manualChunks`) | « Plus tard » (20/11) |
| UI-08 | Minification du renderer | **Fait** (`electron.vite.config.ts`) | — |
| UI-11 | Pause du polling quand la fenêtre est cachée | **Fait pour l'essentiel** (hook `useVisiblePolling`, 5 composants) ; à re-mesurer | — |
| Gain 5 | RPC `staff_dashboard` | **Pas faite** : 3 requêtes directes dans `staffDashboardCore.ts` | « Plus tard » (20/11) |
| P2, D3/D4, D6 | Installeur : exclure les runtimes ONNX inutiles, `@prisma/client` et bibliothèques du renderer en devDependencies, repli `ffmpeg-static` | **Aucun fait** ; `asarUnpack` embarque `onnxruntime-node` en entier | Décision C2 en attente |
| E10 | Enrichissement post-partie (`enrichWithMatchApi` ne regarde que le dernier match) | **Non corrigé** (BE-3, P1 ouvert) | Décision C3 en attente (test sur parties enchaînées) |
| Whisper | `whisper-base` utilisé ; aucun comparatif avec `whisper-small` | Non commencé | Produire le comparatif, puis décision C5 |
| WSC-18 | Tiers manuels écrasés par la web app (pas de colonne `auto_tier`) | **Non fait** : migration de production nécessaire | Décision requise |
| L14 | Filtre `ranked5` | Retiré de l'interface le 19/11, **encore dans le code** (type, enum zod, `queueBucket`, i18n) | Nettoyer ou garder pour d'anciennes sessions |
| E31 | Backend de capture ddagrab (porte de secours, `NXM_RECORDER=ddagrab`, défaut `wgc`) | Toujours en place, **jamais tranché** | Garder ou supprimer |
| #11 | Purge des marqueurs de suppression `sync_records` de plus de 90 jours | En attente | Après revue Cyber |
| #26 | `npm audit` | 45 → 12 avis (`eed9738`), reste dans les outils de développement | À examiner |
| S19-02, 05, 06, 11, 12, 14 | Constats de sécurité encore ouverts | Voir `AUDIT_SECURITE.md` ; S19-01 (Electron 45) attend des tests manuels | — |
| i18n | Clé `microReview.reason.noPrio` | Jamais écrite par le code, présente seulement dans les deux fichiers de langue | Suppression recommandée, à confirmer |
| Phase 2 | Découper les fichiers de plus de 1 400 lignes, logger structuré, crash reporting opt-in | Non fait | Au fil de l'eau |

## 4. Livré (résumé des 52 tâches du plan de novembre)

Tout ce qui suit est **fait, publié** (beta.8 à beta.23) et n'a plus besoin de suivi. L'historique détaillé est dans `archive/PLAN_CHIEF_2026-11-19_au_26.md` (numéros `#1` à `#52` utilisés dans les autres documents).

- **Release et build** : beta.8 → beta.23, `release.ps1` contrôlé (#1, #17), Electron 45.4.1 + electron-builder 26.18 + fuses (#22), baseline des migrations (#20).
- **Fiabilité** : reconnexion (#2), `web/src/api.ts` vérifié contre `AscendAPI` (#18), suppression de compte et contenus de groupe en `SET NULL` (#29, #33), pseudo Riot renommé rattaché au puuid (#38), rôles multiples (#39).
- **Interface** : pack de détourage et choix de skin (#3, #5), fonds de cartes (#8), contrastes et accessibilité clavier (#16, #31, #36), 27 icônes de profil (#37), Design System Penpot resynchronisé (#15).
- **Équipe** : Scouting par groupe (#7), Draft Sim aligné (#6), web app déployée (#9), page Management web, bot Discord durci et déployé (#24), consentement bien-être (#27, #35), textes légaux v0.3 (#21, #30), Mon espace, préparation de session, Organisation.
- **Moteur** : règles recalées sur l'horloge 2026 (#4, #45), bilans phases 0 à 4.
- **Sécurité** : secret YouTube retiré (PKCE), ffmpeg épinglé par empreinte, `REVOKE` des fonctions cron (#25), CSP du renderer.

## 5. Organisation de `docs/`

Voir `README.md` (index). Règle : ce fichier est la seule source de vérité du **statut** ; les plans et rapports détaillent le **comment**. Quand un département livre, le Chief met à jour les §§ 2 à 4 ici, jamais ailleurs.
