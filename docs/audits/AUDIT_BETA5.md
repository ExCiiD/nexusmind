# Audit avant la 2.0.0-beta.5 (12/12/2026)

> Session de release beta.5, à la demande du Chief. Base : dossier principal, `main`, HEAD `d3267624` (10 commits locaux non poussés
> au-dessus de la 2.0.0-beta.4 : site, SEO, correctif des flex `746f438f`) + 115 entrées non commitées (travail du 12/12 des sessions
> Roster, Export, Évaluation, Essais, Comptes staff).
> Captures : `docs/audits/beta5/sweep/` (23 écrans et onglets × 1024×768, 1440×900, 1920×1080, `result.txt`), ignorées par git comme à
> la beta.3. Harnais neuf `ui-harness-matchups` (port 5269, sans HMR, démarré après les dernières modifications), sans CSP, données
> fictives. `sweep-5249-perime/` : premier passage sur le harnais 5249, qui servait encore des modules d'avant les modifications du
> jour (sans HMR, `watch` ignoré) : **ne pas s'y fier**.
> Script : `.harness/_auditbeta5.mjs` (mêmes mesures que `_auditbeta3.mjs` : scroll de page vertical et horizontal, éléments hors d'un
> cadre de carte, textes qui se chevauchent, erreurs console ; rôle staff ou joueur par écran ; ouverture de « Comparer »).

## Synthèse

| Gravité | Nombre |
|---|---|
| **BLOQUANT** | 2 (corrigés) |
| **NON BLOQUANT** | 7 |

Verdict : **la beta.5 peut partir.** Revue Cyber : go, sans correctif bloquant. Ses deux remarques, B5-1 et B5-2, sont corrigées
quand même.

## Inventaire : chaque morceau

| Morceau | État | Notes |
|---|---|---|
| Grille d'essais : catégorie Communication (4 critères), « shotcalling » et « communication » retirés ailleurs | Terminé | `tryoutsGrid.ts` + test |
| Essais › Comparer (2 à 4 joueurs d'un poste, 1 semaine, 3 parties min.) | Terminé | Branché sur `rosterCore` par cet audit (B2) |
| Évaluation des joueurs (Coaching › Joueurs › Évaluation, éditeur de grille, Mon évaluation) | Terminé | Scroll de page à 1024 corrigé (B1) |
| Comptes reliés par le staff (Relier à…, Comptes, Refuser, notification) | Terminé | Comptent dans essais, comparaison, SoloQ (`staffLinkedPuuidsOf`) |
| Fin d'essai : gardé = sub, refusé retire `tryout` | Terminé | Côté serveur, migration 20261221100000 en prod |
| Roster unique (`rosterCore`) | Terminé sur les écrans branchés ; voir N1 pour la salle de draft et le Lobby | — |
| Export des stats (16 écrans et plus, image, PDF, CSV, JSON) | Terminé | Draft Journal, Matchups, Scouting gardent leurs exports dédiés (choix de la session, N5) |
| Correctif des flex (« Min. du roster » indépendant du rôle) | Terminé | Commit `746f438f` |

Aucun morceau à moitié fait : **aucun drapeau ajouté** dans `featureFlags.ts`.

## Vérifications automatiques

| Commande | Résultat |
|---|---|
| `npm run typecheck` (4 tsconfig) | ✅ EXIT 0 |
| `npm run lint` | ✅ EXIT 0, 2 avertissements connus (`scripts/calibrate-tempo.ts:149`) |
| `npm run check:i18n` | ✅ 12 867 clés, fr/en synchronisées |
| `npx vitest run` | ✅ 460 fichiers, **4 974 / 4 974** avant l’audit, **4 981 / 4 981** après les correctifs (`npm run check` EXIT 0) |
| PGlite (`Temp/pg`) | ✅ `test-team-eval` 72 PASS, `test-trial-close-drops-tryout` 22 PASS, `test-staff-linked-accounts` 80 PASS : **0 FAIL**, rollback puis ré-application compris |
| gitleaks (fichiers non commités + 10 commits locaux) | ✅ aucune fuite |

## Production (lecture seule, projet `zwubyzrfpelhxjjezvrh`)

- **Migrations** : appliquées jusqu'à `staff_linked_accounts`. Les trois de la beta.5 le sont sous leurs horodatages d'application :
  `20261220100000` → `20261212133502` (team_eval_grid_player_evals), `20261221100000` → `20261212140007` (trial_close_drops_tryout),
  `20261222100000` → `20261212140239` (staff_linked_accounts).
- **Tables et RPC** : les 31 noms appelés par les fichiers modifiés ou nouveaux (`.from()`, `.rpc()`) existent tous dans `public`
  (dont `team_eval_families`, `team_eval_criteria`, `player_eval_rounds`, `player_eval_scores`, `my_team_evaluations`,
  `group_staff_linked_accounts`, `staff_linked_account_refusals`, `staff_link_account`, `staff_link_session_account`,
  `staff_unlink_account`, `refuse_staff_linked_account`).
- **Edge Functions** : `resolve-staff-linked-account` (v1) et `verify-member-puuid` sont actives.

## CSP

- **Desktop** (`electron.vite.config.ts`) : inchangée et suffisante. L'export lit les icônes de champion sur
  `https://ddragon.leagueoflegends.com` (déjà dans `connect-src`), les polices en `data:` (`font-src 'self' data:`), dessine en
  `data:`/`blob:` (`img-src`). Le PDF passe par le process main (fenêtre cachée, sa propre CSP dans le HTML, SE-1).
- **Web** (`web/public/_headers`) : inchangée et suffisante : `connect-src` contient DDragon, `font-src` `data:`, `img-src` `data:` ;
  le téléchargement passe par un lien `blob:` (navigation, pas une image).

## BLOQUANT

| # | Écran | Problème | Correctif |
|---|---|---|---|
| ✅ B1 | Coaching › Joueurs › **Évaluation**, 1024×768 | 22 px de scroll de page. Le libellé `sr-only` « à travailler » des critères faibles est en position absolue dans le tableau qui défile ; le tableau n'étant pas positionné, ce libellé échappait à son défilement et allongeait la page (même cause que la mémoire « page fit, inner scroll ») | `relative` sur le tableau (`EvalGridTable.tsx`). Mesuré à 0 aux trois tailles, et Mon évaluation aussi |
| ✅ B2 | **Essais** (liste, fiche, Comparer) | Le roster lu était la copie publiée `team_rosters`, pas `rosterCore`. Dans le harnais, Comparer proposait « Soren · sub » au Mid alors que Coaching › Joueurs n'a aucun sub Mid. En production, un sub du groupe absent de l'équipe publiée (ou l'inverse) apparaissait d'un côté et pas de l'autre : exactement le retour « des joueurs différents dans chaque page » | `rosterForCompare` (`rosterCore.ts`) : la ligne publiée reste la cible des stats (`rosterId`), mais le poste et le statut viennent de `rosterCore`, et une ligne que le roster ne tient ni en titulaire ni en sub est retirée. `TryoutsView` l'utilise pour Comparer et pour « titulaire du poste ». 4 tests. Vérifié : Comparer Mid propose « Nyra · titulaire · référence », comme Joueurs, le Lobby et Compositions |

## NON BLOQUANT

| # | Écran / flux | Taille | Problème | Capture |
|---|---|---|---|---|
| N1 | Salle de draft (web) et Lobby › Subs & essais | — | Pas branchés sur `rosterCore`. La salle lit `draft_series_context` (serveur) sur `team_rosters`, le Lobby lit `groupRosterList` et le lineup. Ce sont les mêmes données que `rosterCore` ; elles ne divergent qu'en cas de deux titulaires sur un poste ou d'un essai clos qui garde `tryout`. Vérification du 12/12 sur toute la prod : aucun cas, et la migration 20261221100000 empêche le second. Les cartes du Lobby (verrouillées) n'ont pas été touchées | `sweep/team-space-1440.png` |
| ✅ N2 | Comptes reliés par le staff, B5-1 (Cyber) | — | Si la liste des comptes reliés par le staff ne se lisait pas, l'app publiait quand même les comptes locaux : un compte relié revenu d'une sauvegarde cloud pouvait repartir dans `member_riot_accounts`. **Corrigé** : `publishableLocalAccounts` (`staffLinkedAccountsCore.ts`) renvoie null et `syncLinkedAccountsNow` ne publie rien cette fois ; la synchro locale passe avant la lecture des comptes. 3 tests | — |
| ✅ N3 | CSV, B5-2 (Cyber, existait avant) | — | `csvCell` préfixait d'une apostrophe les nombres négatifs, qui devenaient du texte dans Excel. **Corrigé** : un nombre négatif seul reste un nombre ; `-1+cmd` reste neutralisé. 3 assertions | — |
| N4 | Évaluation (1440) et Mon évaluation (1024) | 1024, 1440 | Signalés « chevauchement » par le script : ce sont les lignes cachées des listes qui défilent dans leur panneau (6e évaluation, critères de Communication sous la note). Faux positifs | `sweep/coach-players-eval-1440.png`, `sweep/my-eval-1024.png` |
| N5 | Export des stats | — | Draft Journal, Fiches matchup et Scouting gardent leurs exports dédiés (`.ascdraft`, A4 scouting) hors du menu commun ; pas de bloc Empreinte sur les cartes (KPIs verrouillés). À décider par l'utilisateur | — |
| N6 | Fiche de partie | 1024 | Le bouton Exporter passe sur une deuxième ligne de la rangée d'onglets (aligné à droite) | — |
| N7 | Écrans déjà signalés à la beta.3, inchangés | — | Mêmes résultats qu'au 11/12 : Statistiques 1024/1920, Historique (note N5 de la beta.3), Lobby (nom gravé sur la carte, « ADC » × « RO »), Erreurs d'équipe 1440 : faux positifs vus à l'œil ; Planning 1920 : 3 px dus à l'enveloppe du harnais | `sweep/result.txt` |

## Ce qui a été parcouru

**Balayage** (23 écrans × 3 tailles) : Statistiques (Analyse, Progression), Historique, Profil, Stats collectives (+ Erreurs),
Sessions d'équipe, Lobby, Planning, Management (Vue d'ensemble, Essais, Comparer), Coaching (Champion Pool, Joueurs, Joueurs ›
Évaluation, Suivi, Rapport hebdo, Draft Sim › Préparation / Réponses / Compositions / Stats), Mon évaluation (joueur), Paramètres,
Tableau de bord. **60 PASS / 69** ; les 9 FAIL restants sont N4 et N7. **Aucun scroll de page** (hors Planning 1920, harnais),
**aucun élément hors d'un cadre de carte**, **aucune erreur console**.

**Roster** : Lobby (Kaito, Vexa, Nyra, Rook, Lumi), Coaching › Joueurs (mêmes titulaires + subs Sora, Mira, ExCiiD, Theo), Draft Sim ›
Compositions (mêmes titulaires par lane), Essais › Comparer (après B2) : un seul roster.

**Captures des sessions** (déjà faites aux 3 tailles par les sessions qui ont codé) : export (`notes/export-stats/captures/`),
évaluation (`notes/eval-joueurs/`), comparaison (`notes/essais-comparaison/`), comptes staff (`design/comptes-staff-12-12/livre/`).

**Verrous** :
- Cartes du Lobby : aucun fichier modifié (`PlayerCard`, `CardFrame`, `AwardFrame`, `LobbyForm`, `TeamSpace*`).
- Grille du calendrier Planning et sa rangée du haut : aucun fichier modifié.
- 10 KPIs de l'Empreinte : aucun fichier modifié (`FundamentalsRadarChart`, `RadarSectors`, `fundamentalsRadarCore`).

## Revue Cyber

**Go, aucun correctif bloquant** (12/12, détail dans `docs/AUDIT_SECURITE.md`, section « Revue de la release 2.0.0-beta.5 ») :
SE-1 à SE-3 présents ; handlers `teamEval` et `staffLinks` en tuples zod stricts, aucun canal orphelin ; `staff-linked-local.json` ne
retire que ce que la synchro a ajouté ; publication sans les comptes liés ; échappement, `csvCell`, colonnes interdites, pseudos
adverses masqués par défaut, aucun auteur exposé, grille absente des images, ni `innerHTML` ni `eval` ; CSP inchangée ;
`release.ps1 -PublishOnly` octet pour octet. B5-1 et B5-2 : corrigés (N2, N3).

## Release : `-PublishOnly` (point ouvert de la beta.4)

`scripts/release.ps1 -PublishOnly` ne relance plus electron-builder (qui remballait l'installeur NSIS : empreinte différente de
celle scannée). Il envoie les fichiers de `release/` **tels quels** (`gh release upload`, installeur et blockmap, puis `latest.yml`),
après avoir vérifié que `latest.yml` décrit cette version et le **sha512 de cet installeur précis**. Le SHA-256 est affiché au build
et à la publication. Vérifié sur les fichiers de la beta.4 : le sha512 calculé est celui de `latest.yml`.

## Build

- `scripts\release.ps1 -NoPublish` depuis le dossier principal, arbre propre, HEAD `1412f21e` (chore(release): 2.0.0-beta.5) :
  contrôles relancés par le script (typecheck, lint, i18n, **4 981 / 4 981**), **aucune ligne « cannot find path for dependency »**.
- Installeur : `release/Ascend-Setup-2.0.0-beta.5.exe` (232 715 293 octets), **SHA-256 `F17389BAC13216DA2A906FDAE972790973B5C3FF4EDE502C36964828C8F624A5`**.
  `latest.yml` décrit 2.0.0-beta.5 et le sha512 de ce fichier (contrôle de `Get-BuiltArtifacts`).
- `app-update.yml` : `owner: ExCiiD`, `repo: ascend`, `provider: github`, `releaseType: prerelease`.
- `app.asar` (55 Mo, 3 424 entrées) : `prisma-client` (22), `@supabase/auth-js` (77), `@supabase/realtime-js` (52), `js-yaml` (37),
  `fs-extra` (42). `app.asar.unpacked` : `uiohook-napi`, `ffmpeg-static`, `onnxruntime-node`, `prisma-client` (moteur `.dll.node`).
- Bytecode V8 : `out/main/index.js` n'est qu'un chargeur de 72 octets (`bytecode-loader.cjs` puis `index.jsc`, 4,8 Mo) ; `minimapWorker.jsc`
  et les chunks du main sont aussi en `.jsc`.
- Démarrage de `release/win-unpacked/Ascend.exe` avec un profil isolé (`NEXUSMIND_USER_DATA`) : fenêtre « Ascend » sur l'accueil,
  **0 erreur console** (lu par CDP après un rechargement). Processus arrêté ensuite, aucun shell laissé dans `release/`.
- **Non publié.** Publication : `scripts\release.ps1 -PublishOnly` après le scan VirusTotal et le go de l'utilisateur ; le fichier
  envoyé est celui-ci, octet pour octet.
