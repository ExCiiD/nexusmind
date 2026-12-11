# Rapport hebdo, 11/12 (DECISIONS, Revue UX point 7)

- `avant-*.png` : la page avant la refonte (harnais, coach).
- `maquette-apres.html` / `.png` : la maquette « après », sur le modèle de Management › Vue d'ensemble.
- `apres-coach-*.png` : la page codée, coach (ouvre sur Rapport hebdo, première boîte dépliée).
- `apres-analyste-*.png` : analyste, Coaching s'ouvre sur Suivi d'équipe ; `apres-analyste-rapport-*.png` : son Rapport hebdo.

## Winrate suspect (16 parties, 19 %)

Lecture de la prod (SELECT seulement), semaine du 07/12 : 16 parties comptées, dont 10 parties `live_…`
(customs que Riot ne renvoie jamais par match-v5). Le détecteur les crée avec `win: false` comme valeur
d'attente (`electron/main/gameDetector.ts`) et ce résultat n'est jamais corrigé : elles comptaient comme
défaites. Sur les 6 parties au résultat connu : 3 victoires, soit 50 %, pas 19 %. Même défaut dans la
« Forme (10) » de Management › Vue d'ensemble (10 % au lieu de 50 %).

Correctif : `src/lib/gameResult.ts` (`hasKnownResult`, `knownWinrate` : parties `live_` et remakes < 5 min hors
winrate), utilisé par `reportCore.ts` et `staffDashboardCore.ts`. Le rapport affiche « 50 % sur 6 ».

Historique : traité dans la suite ci-dessous.

## Suite du 11/12 : résultat inconnu partout

Règle unique `src/lib/gameResult.ts` (`gameOutcome` : win / loss / remake / unknown, `outcomeCounts`), affichage
`src/lib/gameOutcomeView.ts` (« ? » et « R », ton neutre). Rien n'est modifié dans les données stockées.
Captures : `docs/notes/resultat-inconnu-11-12/historique-*.png` (harnais : une custom `live_` et un remake).
