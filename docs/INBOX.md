# Inbox

A scratch list for anything you want remembered across a session gap —
half-formed ideas, "don't forget X", attachments you're about to send. Chat
messages can get lost across a long session's auto-compactions; this file
can't, since it's read fresh at the start of every session.

Add an entry whenever you think of something, in whatever shape it's in.
Claude checks this file at the start of each session and will ask about any
`pending` item instead of silently skipping it.

## Pending

- [ ] (2026-12-10) **Après la v2.0 : drafter Ascend en ligne** (DECISIONS 10/12) — écrire la spec puis lancer une session. Aussi après la v2.0 : affichage des « catches » et de l'occasion ratée dans les fiches de fight (reste de la session Tempo du 05/12).
- [ ] (2026-12-07, nuit) **À reprendre demain (pause demandée par l'utilisateur).** Session « Profil joueur » (local_155ff212) arrêtée en cours : la relancer. Cartes de tournoi : TC1/TC2 corrigés, vérifier les corrections visuelles (vide profil, skins absents, bord du zoom) puis renvoyer à Cyber. Ensuite : review complète de l'app (session Audit), puis go de mise en production v2.0 (ordre dans le dernier récapitulatif du Chief : avertir le staff de la purge du scouting, migrations, /bracket, commit + release, puis alertes bien-être, bot, site avec la politique complète). Extension Chrome soumise, en attente de Google.

- [ ] (2026-12-07) **Extension soumise au Chrome Web Store** (par l'utilisateur, « Publier automatiquement » décoché). Attendre la validation de Google, puis publier depuis le tableau de bord. Toute mise à jour de l'extension = nouveau zip (`node scripts/build-extension.mjs`) + nouvelle soumission.

- [ ] (2026-12-06) **En attente du go de l'utilisateur : v2.0 beta.** Attendre le rapport de Gemini sur la refonte graphique de l'app, travailler dessus, faire la review complète de l'app, puis seulement sortir la v2.0 beta (« review avant de sortir la v2 »). Prêt mais non commité, non appliqué, non déployé : migrations (Tournois v2, purge des rosters et son activation, XP du staff serveur, Labo d'équipe, suppressions À revoir), route /bracket, site (politique 0.5, image de partage, sections), bot (bannière des cadres), puis release depuis le worktree propre.

- [ ] (2026-12-06, nuit) **Tournois v2 : où on en est** (décision « Import de brackets sans payer » dans DECISIONS).
  - Fait, non commité : paramétrage unique, tournoi brouillon, BO par phase, équipes impaires, onglet Management › Tournois, refonte Management + Planning, import Leamateur ; 5 points Cyber (TV1-TV5) corrigés.
  - **Ton go attendu** : appliquer la migration `20261206000000_tournaments_v2` et déployer la route /bracket du Worker `nexusmind-riot-proxy` (Cyber : OK) ; puis une release.
  - **À reprendre demain** (session Tournois v2 arrêtée la nuit du 06/12 à la demande de l'utilisateur) : moteur bracket (copier-coller, sans OCR) puis extension navigateur ; retirer ce qui aurait déjà été ajouté pour l'OCR. **Envoie 2-3 vraies captures de brackets** de sites différents pour régler le moteur.
  - Aussi non commités : Revue et 8 pages en pleine largeur, pseudos de « Avec qui tu gagnes ».

- [ ] (2026-12-05, nuit) **beta.37 publiée pendant que tu dormais** (ta demande : « commit push et release la .37 ensuite éteins le PC »).
  - Fait : migrations prod appliquées (planning_staff_roles, tournaments avec jobs pg_cron OFF, group_season_peaks) ; correctif NFC déployé (verify-member-puuid v4, resolve-guest-puuid v3) ; commit d1ff653 poussé sur main ; release v1.0.0-beta.37 publiée sur GitHub (installeur + latest.yml, auto-update).
  - **À faire par toi** : le test du lecteur de replays sur ton vrai client (`docs/prod/TEST_REPLAY_CLIENT_03-12.md`, 11 étapes, ~40 min, dont l'étape 11 « peak de saison vs split »). La .37 est partie avec « Lancer le replay » et « Garder en vidéo » activés SANS ce test (corrections Cyber R1-R3 faites).
  - **Décisions produit laissées ouvertes (Cyber S3)** : la saison du peak = année UTC (le 1er janvier) alors que la saison Riot ne commence pas le 1er janvier ; si le client donne le peak du split, le peak affiché sera celui du split.
  - Les originaux Midjourney (`assets/sources/`, 73 Mo) sont exclus de git (`.gitignore`), ils restent sur ton disque.
  - Les teamfights/skirmishes perdus n'apparaissent qu'après ré-extraction des parties par l'app .37.

- [ ] (2026-11-27) **Retours joueur sur l'app (lot UI + stats + session auto)**, confiés par le Chief à Front-End (UI) et Back-end (données, session auto) :
  1. Conseil du Codex (résumé hebdo + Mistake Lab) : bloc dépliable.
  2. Stats de session, tableau « Objective participation » : réduit par défaut, bouton pour tout dérouler.
  3. Page stats de session solo : le contenu déborde du scroll (vérifier aussi stats de session d'équipe).
  4. Mistake Lab : « Latest moments » n'affiche que 3 erreurs ; pouvoir dérouler toutes les occurrences.
  5. Mistake Lab : supprimer une erreur (fausse détection) directement depuis la liste, sans passer par chaque Record.
  6. Phrase « Tu gagnes X % des parties où elle arrive, contre Y % des autres parties analysées » jugée ambiguë (surtout quand l'erreur arrive dans quasi toutes les parties, ex. « 7 fois sur 7 parties ») : reformuler, et masquer ou expliquer la comparaison quand l'échantillon « sans » est trop petit.
  7. Onglet Statistiques (analyse détaillée) : y ajouter les stats déjà calculées par les stats de session (participation aux objectifs, solo kills, first blood, temps mort, dégâts aux objectifs/tourelles, vision/min…).
  8. Lancer une session automatiquement quand le Record démarre une partie, même sans objectif ni KPI ; pendant qu'elle est active, la rendre modifiable et proposer d'ajouter un objectif/KPI (petite bulle fermable).

- [x] (2026-11-27, publiée le 27/11) **Release beta.25 avec le correctif des fenêtres de console** (Ascend ouvrait des onglets Terminal : 4 lancements ffmpeg sans windowsHide dans electron/main/recorder.ts, corrigés + test tests/unit/noVisibleConsoleSpawn.test.ts, non commité). L’utilisateur a dit « plus tard » : le proposer au prochain lot publié.

- [ ] (2026-11-24) **Optimiser les requêtes en VITESSE, pas en quantité de données** (Riot surtout, scouting d’équipe en premier : ~1 500 requêtes aujourd’hui). Même quantité de données ou plus, **jamais moins sauf si c’est inutile** ; certaines requêtes ne s’optimisent pas, et c’est OK. Pistes scout : pool instantané par la maîtrise (1 requête / joueur), parties communes aux 5 adversaires téléchargées une seule fois, affichage progressif (les plus récentes d’abord), parallélisme dans le budget du proxy. **Ne PAS** réduire la profondeur par défaut (la saison complète reste). À confier à Back-end + Front-End après le reset du quota (jeudi 26/11).
- [ ] (2026-11-17, repris de l'ancien handoff le 26/11) **Bug « chargement infini / impossible de se reconnecter après déconnexion »** : jamais confirmé corrigé. Demander à l'utilisateur s'il persiste (desktop ou web, étapes) ; sinon le passer en Done. Pistes : `web/src/api.ts`, `web/src/pages/AccountPage.tsx`, `electron/main/ipc/auth.ipc.ts`.
- [ ] (2026-11-26) **Décisions en attente** de l'utilisateur : toutes regroupées dans `docs/DECISIONS_EN_ATTENTE.md`. **Chantier moteur « bilans »** (roams, ganks, quêtes de rôle) : plan dans `docs/moteur/PLAN_MOTEUR_BILANS.md`, feu vert donné le 26/11 (phases en cours, seuils A1b/A1c à valider).

<!-- - [ ] (2026-11-17) Example: UI upgrade — background/icons/popups, details TBD -->

## Done

<!-- Move an item here with the date it was completed, instead of deleting it. -->
