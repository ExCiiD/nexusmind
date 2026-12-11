# Audit avant la 2.0.0-beta.3 (11/12/2026)

> Session de release beta.3, à la demande du Chief. Base : dossier principal, `main`, HEAD `24ea7939` (2.0.0-beta.2) + 252 entrées
> non commitées (tout le travail depuis la beta.2).
> Captures : `docs/audits/beta3/sweep/` (39 écrans et onglets × 1024×768, 1440×900, 1920×1080, `result.txt`) et
> `docs/audits/beta3/flows/<parcours>/` (journaux `*.log`). Harnais `ui-harness-nohmr` (port 5249), sans CSP, données fictives :
> les lignes *(harnais)* sont des limites du harnais, pas des bugs de l'app. Salle de draft : web `web-dev` (5180) et worker
> `wrangler dev --local` (8787, `AUTH_MODE=test`), rien hors de la machine.
> Script de balayage : `.harness/_auditbeta3.mjs` (scroll de page vertical et horizontal, éléments qui sortent d'un cadre de carte,
> textes qui se chevauchent, erreurs console).

## Synthèse

| Gravité | Nombre |
|---|---|
| **BLOQUANT** | 1 (corrigé) |
| **NON BLOQUANT** | 10 |

Verdict : **la beta.3 peut partir** une fois la revue Cyber intégrée (voir la section en fin de document). Le seul bloquant (salle de
draft injoignable depuis le web) est corrigé ; il impose de redéployer le worker `draft.asc3nd.app` **et** la web app avec la
release, dans cet ordre : worker, puis web.

## Vérifications automatiques

| Commande | Résultat |
|---|---|
| `npm run typecheck` (4 tsconfig) | ✅ EXIT 0. `draftAutoLinkCore` est bien dans `tsconfig.node.json` |
| `npm run lint` | ✅ EXIT 0, 2 avertissements connus (`scripts/calibrate-tempo.ts:149`) |
| `npm run check:i18n` | ✅ 12 296 clés, fr/en synchronisées |
| `npx vitest run` | ✅ 449 fichiers, **4 855 / 4 855** (+ `draftRoomCors.test.ts` ajouté par cet audit) |
| PGlite, scripts des migrations nouvelles (PGlite du scratchpad `Temp/pg`) | ✅ `test-admin-access-requests`, `test-draft-answers` 84, `test-draft-autolink` 100, `test-draft-preps` 86, `test-draft-record` 106, `test-draft-series` 103, `test-group-caps` 112, `test-realtime-publication`, `test-realtime-shared-publication`, `test-staff-xp-server` 50 : **0 FAIL**, rollback puis ré-application OK partout |
| `cloudflare/draft-room` `tsc --noEmit` | ✅ |

## Production (lecture seule, projet `zwubyzrfpelhxjjezvrh`)

- **Tables** : les 116 tables (ou buckets) lues par `.from()` dans `src/`, `web/src/`, `electron/`, `cloudflare/*/src`,
  `supabase/functions`, `site/worker.ts` existent toutes.
- **RPC** : les 119 RPC appelées (`.rpc()` et `rest/v1/rpc/…` du worker) existent toutes dans `public`.
- **Edge Functions** : les 9 appelées par l'app et le web sont déployées (`draft-holder`, `draft-record`, `redeem-invite`,
  `web-handoff`, `team-calendar-ics`, `team-report`, `verify-member-puuid`, `delete-account`, `resolve-guest-puuid`), ainsi que
  `redeem-invite-link` (appelée par le site). Le seul écart local, `redeem-invite-link/index.ts`, porte sur un commentaire.
- **Migrations** : toutes appliquées jusqu'à `draft_series_autolink` (20261218000000), sous leurs horodatages d'application. Les
  quatre non appliquées sont bien absentes : `20261211160000_drop_announcements` (les tables `announcements` et
  `announcement_dismissals` sont encore là), `20261212110400` (purge des séries), `20261212130100` (déclencheur de fin de game),
  `20261210234700_team_rofl_purge_on`. **L'app ne dépend d'aucune d'elles** : plus aucun appel aux annonces, la purge et le
  déclencheur sont côté serveur.
- Ordre à tenir : `20261211160000_drop_announcements` seulement **après** la sortie de la beta.3 (desktop + web) et le redéploiement
  du bot Discord (`cloudflare/discord-bot/src/index.ts` a perdu le relais des annonces). Une beta.2 encore installée affichera alors
  une erreur de chargement dans sa bulle d'annonces : attendu, noté par la migration.

## CSP

- **Desktop** (`electron.vite.config.ts` → `out/renderer/index.html`) : inchangée et suffisante. Le renderer n'appelle aucun hôte
  nouveau : « Lancer la draft », le lien auto et la lecture des fichiers `.ascendraft` passent par le process main (IPC).
- **Web** (`web/public/_headers` → `web/dist/_headers`) : `wss://draft.asc3nd.app` était déclaré, **`https://draft.asc3nd.app` ne
  l'était pas** → bloquant B1.

## BLOQUANT

| # | Écran / flux | Problème | Correctif |
|---|---|---|---|
| ✅ B1 | Drafter sur le **web** : « Lancer la draft » (`web/src/api.ts` `draftLaunch`), première visite du responsable sur le lien d'un scrim ou d'un tournoi (`web/src/draft/Entry.tsx` → `openAutoRoom`, `createRoomIfMissing`) | Le navigateur fait `POST https://draft.asc3nd.app/v1/series` avec un en-tête `Authorization`. Deux refus en prod : la CSP web ne l'autorisait pas (`connect-src` n'avait que `wss://draft.asc3nd.app`), et le worker ne répondait pas au préflight CORS (OPTIONS → 404, aucun `Access-Control-Allow-Origin`). Une salle « auto » dont personne n'ouvre la salle depuis le desktop ne se créait donc jamais. Non vu avant : la CSP n'est pas appliquée en dev et les tests des lots passaient par le harnais desktop ou par WebSocket | `https://draft.asc3nd.app` ajouté au `connect-src` de `web/public/_headers` ; `cloudflare/draft-room/src/cors.ts` branché sur `/v1/series` seulement : préflight 204, origine autorisée `https://app.asc3nd.app` uniquement (plus `http://localhost|127.0.0.1:<port>` en `AUTH_MODE=test`), méthodes POST, en-têtes `authorization, content-type`, pas de credentials, `Vary: Origin`. Test `tests/unit/draftRoomCors.test.ts` (origines, préflight, en-têtes, CSP). Vérifié dans le navigateur : depuis `localhost:5180`, la réponse du worker local est lisible (avant : « Failed to fetch »). **Worker et web à redéployer avec la release** |

## NON BLOQUANT

| # | Écran / flux | Taille | Problème | Capture |
|---|---|---|---|---|
| ✅ N1 | Salle de draft web, bulles d'aide repliées | 1024, 1440 | **Corrigé 11/12 (décision de l'utilisateur, règle ferme : rien ne couvre rien).** La pile de bulles masque maintenant des slots vides entiers : fond opaque, et hauteur arrondie au bas du slot qui contient bulles et pastille (`coverHeight`, `HelpBubbles.tsx`, test `draftHelpCover.test.ts`). Vérifié sur une draft complète (bans, picks A à E, second tour de bans) aux 3 tailles. `_salleHelp1212b3` a reçu un contrôle strict : aucun texte ni icône hors de l'aide ne touche une bulle ou une pastille, sauf entièrement masqué. Résultat : 21 PASS, 0 FAIL. Captures dans `flows/fix-aides/`. Constat d'origine : La pastille « +2 aides » recouvre en partie le libellé « En attente » du slot vide B5 (on lit « te » à côté). Le cadre de la bulle couvre B4-B5, ce qui est voulu ; seule la pastille déborde sur le libellé. Correction possible : fond opaque sur la zone `.hz` ou masquer les libellés des slots couverts. Laissé au Drafter (design validé) | `flows/salle-_salleHelp1212/pick-c-1024.png` |
| N2 | Fiche matchup › « Jouer la lane » et « L'essentiel » | 1440, 1920 | Les cartes s'arrêtent à mi-hauteur, environ 40 % de vide dessous. Pages de formulaire à hauteur de contenu | `flows/matchup/sheet-timings-obsidian-1440.png`, `sheet-recap-obsidian-1920.png` |
| N3 | DevAdmin › Demandes d'accès | 1920 | Panneau pleine hauteur, 5 demandes : la moitié basse est vide | `flows/access/` |
| N4 | Coaching › Rapport hebdo | 1440, 1920 | Environ 80 px vides sous la carte (hauteur de contenu) | `sweep/coach-reports-1440.png` |
| N5 | Historique, note de bas de liste | toutes | « Le résultat se lit dans la puce V / D » : ne mentionne pas « ? » (résultat inconnu) ni « R » (remake), que la liste affiche maintenant | `sweep/history-1920.png` |
| N6 | Résultat inconnu et remake hors winrate | — | Pris en compte partout où passe `gameResult.ts` (13 fichiers : dashboard, stats, historique, revue, rapport, stats collectives, scouting…). Calculent encore le winrate sans `knownWinrate` : `personalReviewCore.ts:754` (Bilan, parties classées : un remake y compterait comme défaite), `playerProfileStatsCore.ts:205` (profil joueur, scrims), `lobbyFormCore.ts:160`, `opponentDossierCore.ts:130`. Sources à résultat connu (ranked, fin de partie LCU) : effet marginal | — |
| ✅ N7 | Politique de confidentialité | — | **Corrigé 12/12** : la 0.8, validée par l'utilisateur, est reportée dans les quatre fichiers (app et site, FR et EN) et dans les conditions. Le paragraphe structures attend leur sortie. La purge `20261212110400` est allumée par le Chief à la publication. Il n'existe aucun mécanisme dans l'app pour annoncer une nouvelle version de la politique (§ 11 le promet) : à dire dans les notes de version. Constat d'origine : La 0.8 (retrait des annonces, Drafter, structures, comptes refusés du lien d'équipe) n'est pas prête (`INBOX.md` 11/12). Le Drafter et les quotas sont déjà actifs en prod depuis le 11/12 : **à trancher par le Chief** avant ou juste après la publication | — |
| N8 | Prod : tables des annonces | — | Encore présentes (migration de suppression volontairement non appliquée) : à appliquer après la release et le bot Discord, voir plus haut | — |
| N9 | *(harnais)* Salle de draft locale | — | Depuis le lien auto (20261218000000), la page web lit `draft_series_gate` sur la prod : une salle créée sur le worker local répond « Lien inconnu ». En prod l'app crée la ligne avant (`create_draft_series`), la porte répond « manual ». Les scripts `_salle*1212` ont été relancés avec la porte simulée (`*b3.mjs`) : NoPrep 3, Help 22, Lanes 15, Contexte 6 PASS. `_salleEpuree1212` et `_matchupsheet1012` sont périmés (salle et fiche refaites depuis) | — |
| N10 | *(harnais)* Planning | 1920 | 3 px de scroll : l'enveloppe `py-2` du harnais, comme à la beta.2 ; la vraie page est à 0 | — |

## Ce qui a été parcouru

**Balayage** (39 écrans × 3 tailles, `sweep/result.txt`) : **aucun scroll de page** vertical ou horizontal (hors N10), **aucun élément
hors d'un cadre de carte**. Les chevauchements signalés par le script ont tous été regardés à l'œil : faux positifs (textes coupés
par une zone qui défile à l'intérieur, comme le Bilan, l'Historique et le Labo ; nom gravé sur une carte du Lobby ; titres de l'Aide
suivis d'un tiret sur la même ligne).

**Parcours relancés** (journaux dans `flows/`, tous à 0 FAIL) :

| Fonction | Script | Résultat |
|---|---|---|
| DevAdmin › Demandes d'accès | `_accessrequests1112` | 33 PASS |
| Écran des structures (DevAdmin › Liens d'équipe, quotas, page `/invite`) | `_teamlinks1112` | 42 PASS |
| « Lancer la draft » | `_lancerdraft1212` | 48 PASS |
| Lien créé avec chaque scrim ou tournoi | `_autolink1812` | 132 PASS |
| Réponses et Compositions (bibliothèque) | `_draftlib1612` | 66 PASS |
| Préparation refaite | `_prepa1712` | 54 PASS |
| Stats de draft | `_draftstats1212` | 18 PASS |
| Journal navigable (séries, journée) et exports | `_journalSeries1212`, `_journalDay1212` | 18 PASS, pas de scroll |
| Salle web `/draft` : bulles d'aide, lanes, contexte, sans préparation | `_salle*1212b3` | 46 PASS (voir N1, N9) |
| Fiche matchup (4 onglets × 3 tailles × Obsidian et Latte) | `_matchupsheetb3` | 30 PASS |
| Rapport hebdo (coach, joueur) | `_rapport1112` | pas de scroll aux 3 tailles |

**Contenu vérifié** :
- UX phase 2 : Mon plan › Focus, Planning sans texte « 5/5 DISPO » dans la bande (décision du 11/12), Revue › « À revoir », Coaching sans « Mon plan de développement » côté joueur.
- Rapport hebdo : modes Hebdo / Période / Post-tournoi, copier, lien de partage.
- Résultat inconnu « ? » et remake « R » : puces dans l'Historique (« ? » pour une custom jamais rendue par Riot, « R » pour une partie de moins de 5 min), exclus des winrates via `knownWinrate` (`tests/unit/gameResult.test.ts`). Voir N5 et N6.
- **Annonces entièrement retirées** : plus de `announcements*.ts`, de bulle, d'abonnement Realtime, de « Mon espace » des annonces, de relais Discord. Restent seulement les deux actions XP historiques (`staffXpCore.ts:60`), gardées pour l'XP déjà gagnée : voulu.

**Verrous** :
- Cartes du Lobby : aucun fichier modifié, identiques à l'œil.
- Grille du calendrier Planning et sa rangée du haut : `WeekGrid.tsx` ne change que le texte de la bande verte (décision du 11/12).
- 10 KPIs de l'Empreinte : aucun fichier modifié.

## Limites de cette revue

- Thème Latte : vu seulement sur la fiche matchup.
- Le paquet est vérifié après le commit (voir « Build »), pas ici.
- Le CORS a été vérifié sur le worker local ; le comportement réel de `draft.asc3nd.app` dépend du redéploiement.

## Revue Cyber

**OK, aucun correctif bloquant** (session Cyber, 11/12, détail dans ses notes `cyber-beta3.md`) :
- IPC : tous les nouveaux canaux passent par `validatedHandle` avec des schémas zod stricts ; `draft:launch` part du process main, l'URL du worker est figée dans l'app packagée ; fichiers `.ascdraft` pris seulement par la boîte de dialogue, taille plafonnée ; PDF rendu en sandbox sans JavaScript.
- Web : jeton de lien retiré du fragment puis gardé en `sessionStorage` ; `devjwt` et port local seulement en DEV ; `/draft/*` en no-referrer et no-store.
- CORS de B1 validé : origine comparée exactement à `https://app.asc3nd.app` ; origines locales seulement en `AUTH_MODE=test` (absent de `wrangler.toml`) ; pas de credentials, `Vary: Origin`, posé sur `/v1/series` seulement ; `connect-src` cohérent. **Le worker doit être redéployé avant ou avec le web.**
- Desktop : CSP du renderer inchangée, aucun nouvel hôte côté renderer.
- Annonces et MySpace : aucun canal IPC orphelin. Hors beta.3 : cinq anciens handlers non exposés (`prefs:*-player-filters`, `stats:*-followed-player(s)`) à nettoyer plus tard.

## Build

- `scripts\release.ps1 -NoPublish` depuis un arbre propre (HEAD `7320ffa8`) : `release/Ascend-Setup-2.0.0-beta.3.exe` (231 Mo), aucune ligne « cannot find path for dependency ».
- Premier essai arrêté par les tests : `tests/unit/staffXpIpc.test.ts` (5 échecs, XP restée à 100). Le fichier passe seul (3 fois sur 3) et dans la suite complète relancée (4 859 / 4 859). Cause : `call()` attend 50 ms fixes l'écriture asynchrone du ledger XP, trop court sous la charge de la suite. **Test instable, pas l'app** : à rendre déterministe (attendre `settleStaffXp` ou sonder) après la release.
- `app.asar` (52 Mo) : `prisma-client` (21 entrées), `@supabase/auth-js` (78), `@supabase/realtime-js` (53), `js-yaml` (37), `fs-extra` (42). `app.asar.unpacked` : `uiohook-napi`, `ffmpeg-static`, `onnxruntime-node`, `prisma-client`.
- Démarrage de `release/win-unpacked/Ascend.exe` avec un profil isolé (`NEXUSMIND_USER_DATA`) : 63 migrations locales appliquées, fenêtre « Ascend » sur l'accueil, **0 erreur console** (lu par CDP), aucune erreur dans les journaux. Processus arrêtés ensuite, aucun shell laissé dans `release/`.
- Captures de maquettes du Drafter (`docs/notes/drafter-11-12/*.png` et `img/`, 64 Mo, dont des images Data Dragon) **non commitées** : ajoutées à `.gitignore`, régénérables depuis `src/`.
