# Export des statistiques — inventaire et conception (12/12)

Demande de l'utilisateur (DECISIONS 12/12) : « rend toutes les statistique disponible sur ascend exportable /
extractable pour en faire du contenu (post fb/twitter etc..) ou bilan pro d'un analyste ».

État : **maquette envoyée pour validation, aucun code**. Maquette : `maquette/` (captures réelles du harness,
obsidian, 1440×900) :

- `1-menu-stats-collectives.png` : bouton « Exporter » et son menu sur Stats collectives › Joueurs ;
- `2-bouton-statistiques.png` : le même bouton, même place (bout droit de la rangée d'onglets), sur Statistiques ;
- `3-image-reseaux.png` : la fenêtre « Image pour les réseaux » ;
- `carte-c1.png` Ma semaine 1080×1080 · `carte-c2.png` Équipe 1200×675 · `carte-c3.png` Progression 1080×1080 ;
- `pdf-page1.png` : page 1 du bilan PDF (A4, rendu ×2).

Sources HTML des cartes et du PDF : `maquette/src/` ; scripts : `.harness/_exportmenu1212.mjs`,
`.harness/_exportcards1212.mjs`, `.harness/_exportprobe1212.mjs`.

---

## 1. Inventaire des écrans de stats et de leurs exports actuels

| Écran | Route / fichier | Ce qu'il montre | Export aujourd'hui |
|---|---|---|---|
| **Statistiques › Analyse** (Ta semaine, Ce qui te fait gagner, Champions, Habitudes et matchs, Tempo, Moyennes) | `#/stats` · `pages/Analytics/AnalyticsPage.tsx`, `pages/DetailedStats/StatsSections.tsx`, `StatsTempo.tsx`, `StatsSeason.tsx` | semaine (parties, WR, reviews), insights, champions, tempo, moyennes par période | **aucun** |
| **Statistiques › Progression** (Comparer deux bilans, Où j'en suis, Compétences) | `#/stats?tab=progress` · `ProgressionTabs.tsx`, `ProgressSummary.tsx` | 29 mesures bilan 1 → bilan 2 avec évolution | **aucun** |
| **Statistiques › Succès** | `#/stats?tab=badges` | badges | aucun (hors périmètre : pas une stat de jeu) |
| **Empreinte** (radar 10 KPIs **verrouillés**) | `components/Charts/FundamentalsRadarChart.tsx`, `RadarSectors.tsx`, `lib/fundamentalsRadarCore.ts` ; affichée au Tableau de bord, Analyse, fiches de session/partie, Récap collectif, fiche d'essai | KP, KDA, DMG/m, Eff, Gold/m, CS/m, Gold@15, CS@15, XP@15, FB en 3 secteurs | **aucun** |
| **Profil** | `#/profile` · `pages/Profile/ProfilePage.tsx` ; profil d'un autre : `#/player/:id` `PlayerProfilePage.tsx` | carte joueur, parties / reviews / clips / jours, titres, chemin d'ascension | aucun (le profil public est un lien, pas un export) |
| **Historique** | `#/history` · `pages/History/HistoryPage.tsx` | parties et sessions, KDA, CS/min, vision, durée | « Partager » une session (lien, Discord) via `components/Share/ShareSessionDialog.tsx` ; **pas de fichier** |
| **Fiche de partie** | `#/stats/:matchId` · `DetailedStatsPage.tsx`, `StatsTimelineFigures.tsx` ; phase de lane `#/lane-phase/:id` | stats détaillées d'une partie, timeline | « Partager » une review (`ShareButton.tsx`, lien / coach / Discord) ; pas de fichier |
| **Fiche de session** (solo et équipe) | `#/history/session/:id/stats` `SoloSessionSheetPage.tsx` ; `#/team-sessions/:id/player/:uid` `components/TeamSession/PlayerSheet.tsx` | radar, moyennes de la session, parties | aucun |
| **Stats collectives** (Récap, Parties, Joueurs, Fiche joueur, Objectifs, Erreurs d'équipe) | `#/team` · `pages/Team/CollectiveStatsTab.tsx`, `CollectiveRecap.tsx`, `CollectiveDetail.tsx`, `analyst/ObjectivesView.tsx` | WR, KDA, gold/min, vision ; tableau joueurs (26 colonnes) ; « qui porte l'équipe » ; objectifs | **aucun** (seulement l'**import** CSV Replaybook / .rofl) |
| **Sessions d'équipe** | `#/team-sessions` · `pages/TeamSessions/*` | historique des sessions, réunions, fiches joueur | aucun |
| **Rapport hebdo** (Hebdomadaire / Période / Post-tournoi) | `#/coaching?tab=reports` · `pages/Coaching/WeeklyReportSection.tsx`, `lib/report` | parties, WR, reviews, erreur principale, objectifs, expériences par joueur ; erreurs récurrentes | « **Copier en texte** » et « **Lien de partage** » (instantané) ; pas de fichier |
| **Suivi équipe** | `#/coaching?tab=followup` · `pages/Coaching/followup/*` | semaine par joueur, KPIs suivis, notes | aucun |
| **Draft Sim › Stats** | `#/coaching?tab=draft` · `analyst/DraftStatsSection.tsx` | champions joués, WR, bans | aucun |
| **Draft Sim › Journal** | `analyst/DraftSeriesJournal.tsx`, `DraftViewer.tsx` | séries jouées, ordre de draft | **PDF, CSV, `.ascdraft`** (`lib/draftExportCore.ts`, IPC `draftfile:save` / `draftfile:save-pdf`) → **modèle repris** |
| **Fiches matchup** | `#/matchups` · `lib/matchupExportCore.ts`, IPC `matchups.ipc.ts` | tableau de matchups | **CSV, PDF** (même méthode) |
| **Replays externes / scouting PDF** | `#/external/:id/pdf` · `pages/External/ExternalPdf.tsx` | série d'une autre équipe, A4 2 pages | **PDF** (aperçu + options thème / noir et blanc) |
| **Essais** (fiche, stats d'essai, Comparer) | `#/trial/:g/:c` `TrialSheetPage.tsx`, `components/Trials/TrialStatsView.tsx`, `CompareView.tsx` | stats en équipe du candidat, grille, comparaison 2–4 joueurs | aucun — **fichiers d'une autre session** : le menu y sera posé par elle ou après son lot |
| **Annonce LFT, cartes de récompense** | `components/lft/exportPoster.ts`, `electron/main/lftPoster.ts`, IPC `lft:export-png` | affiche PNG | **PNG copier / enregistrer** (app seulement, fenêtre cachée + `capturePage`) |
| **Web app** | `web/src/pages/TeamStatsPage.tsx`, `TeamPage.tsx`, `MyReviewsPage.tsx` | stats d'équipe en lecture | aucun |

Constat : trois exports « fichier » existent (Draft Journal, Matchups, Scouting) avec la même méthode (HTML échappé
imprimé dans une fenêtre cachée sans script ; CSV BOM + CRLF + `;` en FR + cellules protégées contre l'injection de
formule), mais chacun a son propre bouton, ses libellés et son IPC. Les PNG existent seulement dans l'app (LFT).

---

## 2. Conception

### 2.1 Un seul système : `src/lib/statsExport/` + `<ExportMenu>`

```
écran de stats ──(données déjà chargées par l'écran)──► ExportSource (pur, décrit l'export)
                                                            │
                     ┌──────────────────────────────────────┼─────────────────────────────┐
                     ▼                                      ▼                             ▼
          cardSvg(block, format)                pdfHtml(source, options)           csv(source)
          SVG échappé, polices embarquées       HTML échappé, A4, SVG sobres       BOM, CRLF, ; FR / , EN
                     │                                      │                             │
          canvas → PNG (app ET web)             app : printToPDF fenêtre cachée     app : dialogue d'enregistrement
          Copier : presse-papiers               web : page imprimable sans script   web : téléchargement
          Enregistrer : fichier
```

- **`ExportSource`** (type pur) : `screenId`, titre, période, filtres appliqués (libellés), `audience`
  (droits de l'écran), et des **sections typées** : `kpis` (valeur, delta), `table` (colonnes, lignes), `bars`
  (série semaine par semaine), `radar` (les 10 KPIs de l'Empreinte, **tels quels**), `cardBlocks` (blocs
  postables). Chaque écran fournit un hook `useXxxExportSource()` qui **ne fait aucun appel réseau** : il lit les
  données que l'écran affiche déjà → mêmes droits que l'écran, coût serveur nul.
- **`<ExportMenu source>`** : bouton « Exporter » (icône téléchargement), **toujours le dernier bouton à droite de
  la rangée d'onglets de la page**. Trois entrées : « Image pour les réseaux… », « Bilan PDF… », « Données CSV ».
  Une entrée sans contenu est grisée avec la raison (« aucune partie sur la période »).
- **Rendu PNG unique app + web** : la carte est un SVG construit par une fonction pure (texte échappé, polices
  Sofia Sans embarquées en base64, icônes de champion lues sur DDragon puis embarquées), dessiné sur un canvas
  (`1080×1080` ou `1200×675`, échelle 1) → `toBlob('image/png')`. Copier : `navigator.clipboard.write`
  (ClipboardItem). Enregistrer : web = téléchargement ; app = dialogue système. Pas de fenêtre cachée, pas de
  serveur.
- **PDF** : on généralise `draftExportCore` → `pdfHtml()` (en-tête équipe + logo, période, filtres, tableaux,
  graphiques en barres SVG, pied « asc3nd.app · page n/N » + mention légale Riot). App : le handler
  `draftfile:save-pdf` devient `export:save-pdf` avec un pied de page par type d'export ; web : page imprimable
  sans script (`printHtml`, déjà en place).
- **CSV** : `csvCell` / BOM / séparateur de `matchupExportCore`, une ligne d'en-tête commentée par les filtres
  (`# Période : 30 j · Sources : toutes · Min. roster 3`).
- **IPC** (app) : un seul canal `export:save` (`png` | `csv`, nom, contenu borné) + `export:save-pdf`, chemin choisi
  uniquement par le dialogue système, comme `draftfile:*`. → **revue Cyber** avant code (un message).
- Draft Journal, Matchups et Scouting gardent leurs formats mais passent par le même menu et les mêmes fonctions
  (pas de logique copiée).

### 2.2 Les cartes réseaux

Format au choix **1080×1080** (Instagram, FB) ou **1200×675** (X/Twitter, Discord). Fond obsidian `#07080C`,
panneau `#0E1118`, filet `#373F50`, accent or `#E5A93C`, victoire `#2ED573` ; titres Sofia Sans Condensed
800 en capitales ; chiffres très gros ; cadre fin, rien ne dépasse ; une seule couleur d'accent ; aucune
courbe décorative. En bas : marque Ascend + **« asc3nd.app »** discret.

Blocs postables :

| Bloc | Source | Contenu |
|---|---|---|
| **Ma semaine** | Statistiques › Ta semaine | parties, WR, 4 KPIs avec écart vs semaine précédente, top 3 champions |
| **Équipe** | Stats collectives | WR, parties, KDA, gold/min, vision ; ligne par joueur (rôle, KDA, KP) |
| **Progression** | Progression / Suivi équipe | barres semaine par semaine d'une mesure choisie, écart début → fin |
| **Record** | Historique / fiche de partie | meilleure partie de la période (KDA, CS/min, dégâts) sur un champion |
| **Empreinte** | radar | le radar 10 KPIs **inchangé** (axes, secteurs, ordre) |

La fenêtre « Image pour les réseaux » : aperçu à gauche + choix du bloc ; à droite format, contenu (pseudos de mes
joueurs, pseudos adverses décoché, logo), **légende suggérée** à coller sous l'image (texte généré en local à partir
des mêmes chiffres, modifiable), « Copier l'image » (principal) et « Enregistrer… ».

### 2.3 Le bilan PDF et le CSV

PDF A4 portrait, fond blanc (lisible à l'impression), accent or sobre : page 1 = en-tête (logo équipe, nom,
période, filtres, date d'export), chiffres clés, tableau principal ; pages suivantes = détail par joueur,
barres semaine par semaine, objectifs. Option « Noir et blanc » comme le PDF scouting. CSV = exactement le
tableau de l'écran avec les filtres appliqués, une ligne par joueur / partie / mesure.

### 2.4 Règles (appliquées par le code commun, pas par chaque écran)

1. **Droits** : l'export ne lit que ce que l'écran a déjà chargé (même RLS, même filtre de rôle). Un joueur sans
   droit staff n'exporte que ses propres lignes là où l'écran n'en montre pas plus.
2. **Pas de préparation de draft** : `ExportSource` n'accepte que des types de section en liste blanche ;
   DraftPrep, Réponses, Compos et Dossiers adverses n'en produisent aucun. Draft Sim › Stats n'exporte que les
   parties **jouées**.
3. **Pas de Riot ID adverse** dans une image : les noms adverses deviennent « Adversaire » / le tag d'équipe ;
   case « Afficher les pseudos adverses » **décochée par défaut**, à cocher à chaque export (non mémorisée).
4. **Transformatif seulement (règles Riot)** : on exporte les agrégats et les mesures calculées par Ascend, et
   les lignes que l'écran montre ; jamais le JSON de match, la timeline brute ou un historique Riot complet.
   Mention « Ascend isn't endorsed by Riot Games… » dans le pied du PDF et en commentaire du CSV.
5. **Coût serveur nul** : tout est généré en local (canvas, printToPDF, Blob).

### 2.5 Ordre de livraison proposé (après validation)

1. Cœur `statsExport` + `<ExportMenu>` + IPC (revue Cyber) + tests vitest (CSV, échappement, règles 2 et 3).
2. Statistiques (Ta semaine, Progression), Stats collectives, Rapport hebdo.
3. Historique, fiches de partie / session, Suivi équipe, Sessions d'équipe, Draft Sim › Stats, web.
4. Essais : après le lot de la session Essais (fichiers à elle).

---

## 3. Livré (12/12, non commité)

Maquette validée par l'utilisateur, avec l'ajout « les analystes extérieurs extraient les stats et font leur visuel
tout seuls » (DECISIONS 12/12) → entrée « Données et graphiques… ».

- Cœur pur `src/lib/statsExport/` : `types`, `data` (CSV FR/EN, JSON, TSV, colonnes au choix), `card` (SVG 1080×1080
  et 1200×675, graphique seul clair/sombre), `pdf` (A4, tableaux larges coupés en groupes de 12 colonnes),
  `rules` (écrans autorisés, colonnes interdites, pseudos adverses), `caption`, `fmt`, sources `collective` et `personal`.
- UI commune `src/components/StatsExport/` : `ExportMenu` (Image, Données et graphiques, Bilan PDF, Tableau CSV),
  `ImageDialog` (bloc, format, titre et chiffres au choix, pseudos adverses décochés, légende), `DataDialog`
  (tableau, colonnes, aperçu, CSV / JSON / copier pour tableur, graphiques seuls SVG / PNG), `exportIo`
  (rendu canvas, presse-papiers, enregistrement).
- IPC `statsexport:save` / `statsexport:save-pdf` (`electron/main/ipc/statsExport.ipc.ts`) : revue Cyber demandée.
- Branché sur **Stats collectives** (app + web, même composant) et **Statistiques** (Analyse et Progression).
- Correctif au passage : à 1024 px les boutons d'en-tête de Stats collectives chevauchaient l'onglet « Erreurs
  d'équipe » (déjà avant) ; ils sont maintenant dans la rangée, les onglets défilent avant de les toucher.
- Vérifs : typecheck, lint, check:i18n, vitest complet (4 948 + 4 nouveaux), captures 1024 / 1440 / 1920 sans
  scroll de page dans `captures/`, et vrais fichiers sortis du harness (`captures/fichier-*`).

## 4. Écrans branchés (12/12, suite demandée par le Chief)

Statistiques (Analyse, Progression), Stats collectives (app + web), Historique, Profil, fiche de partie, fiche de session
solo, Rapport hebdo, Suivi équipe, Sessions d'équipe, Draft Sim › Stats (parties jouées seulement). Sources dans
`src/lib/statsExport/sources/` (`collective`, `personal`, `screens`), une par écran, sans appel réseau.

- Revue Cyber reçue (OK) ; SE-1 (partition PDF en mémoire, seul data: passe, CSP dans le HTML), SE-2 (SVG : data:image
  et data:font seulement) et SE-3 (boîte rattachée à l'émetteur, délai 20 s) appliqués et testés. Sa remarque sur le
  connect-src du web est fausse : ddragon y est autorisé.
- Le menu s'ouvre du côté où il y a de la place ; le bouton reste groupé à droite quand la rangée passe à la ligne.
- Captures : `captures/` (Stats collectives, Statistiques, dialogues), `captures/ecrans/` (8 autres écrans × 3
  tailles), `captures/fichiers/` (vrais PNG, CSV, JSON, PDF sortis du harness + rendu d'un PDF ouvert).

## 5. Essais et évaluations (12/12, après la session Essais)

- **Essais › Comparer** : stats de tous les joueurs comparés ; la grille du staff part dans les données et le PDF
  seulement, jamais dans une image ; pour un joueur du roster, seules ses évaluations **visibles** comptent.
- **Fiche d'essai** et **fiche joueur d'une session d'équipe** : même source (`buildSheetSource`), stats seulement.
  Dans le harness, aucun candidat n'a de session : le bouton de la fiche d'essai y est grisé (« rien à exporter »).
- **Coaching › Joueurs › Évaluation** (staff) : évaluations visibles seulement, sans auteur, **pas d'image** (l'entrée
  l'explique). **Mon évaluation** (joueur) : ses évaluations visibles, image autorisée.
- Captures : `captures/essais/` (5 écrans × 3 tailles), `captures/fichiers-essais2/` (PNG, CSV, JSON, PDF de Comparer).

## 6. Reste

- Draft Journal, Fiches matchup et Scouting gardent leurs exports dédiés (formats `.ascdraft`, A4 scouting) : pas
  déplacés sous le menu commun, à décider.
- Empreinte : pas de bloc radar sur les cartes (10 KPIs verrouillés ; seulement si l'utilisateur le demande).
- Fiche de partie à 1024 px : le bouton passe sur une deuxième ligne de la rangée d'onglets (aligné à droite).
