# Contrat : review partielle et review complète

Décision du 29/11/2026 (`docs/DECISIONS.md`). Back : `src/lib/reviewStatusCore.ts` (logique pure), `electron/main/reviewProgress.ts`, `electron/main/ipc/reviewProgress.ipc.ts`. Desktop uniquement : les trois méthodes sont optionnelles dans `window.api` (absentes sur le web).

## Les trois niveaux

`ReviewLevel = 'none' | 'partial' | 'complete'`

| Niveau | Quand |
| --- | --- |
| `complete` | Au moins une action sur la partie : réponse ou « Not a mistake » en micro review, erreur ajoutée, supprimée ou retaggée, review enregistrée (objectifs cochés, notes), note écrite dans le lecteur. Stockée dans `Game.reviewActionAt`. |
| `partial` | Sans action, la vidéo a été lue au moins 60 s en temps cumulé (`Game.watchedSec`). Les anciennes « Review courte » obtenues en regardant 60 s (statut `reviewed`, sans action) comptent aussi comme partielles. |
| `none` | Ni l'un ni l'autre. |

Une partie `partial` ou `complete` a toujours `reviewStatus = 'reviewed'` : elle sort donc de tous les comptes qui excluent `reviewed` (badge « À reviewer », `needsReview` du tableau de bord, Historique, Session). On ne repasse jamais à un niveau inférieur, sauf quand la review elle-même est supprimée (`review:delete` relit les données restantes).

## Calculer le niveau côté écran

Chaque payload de `Game` qui inclut ses colonnes (`reviewStatus`, `watchedSec`, `reviewActionAt`) et `review` donne le niveau sans appel IPC :

```ts
import { reviewLevelOf } from '@/lib/reviewStatusCore'
const level = reviewLevelOf({ ...game, hasReview: game.review != null })
```

Le niveau est déjà fourni, dans le champ `reviewLevel`, par :
- `analytics:get-sessions` (chaque `games[]`, avec aussi `watchedSec`) ;
- `analytics:get-game-history` ;
- la liste de l'Historique, onglet Parties (`stats` : `reviewLevel`, `watchedSec` ; vaut `'none'` pour une partie non importée) ;
- `coachGamesByIds` (`reviewLevel`, et `reviewed` = niveau différent de `none`).

## `window.api`

```ts
reviewAddWatchTime?(gameId: string, seconds: number): Promise<GameReviewProgress>
reviewProgress?(gameIds: string[]): Promise<Record<string, GameReviewProgress>>   // ids inconnus omis, 2000 max
reviewRate?(scope?: { gameIds?: string[]; sessionId?: string; last?: number }): Promise<ReviewRateSummary>

interface GameReviewProgress { gameId: string; reviewLevel: ReviewLevel; watchedSec: number; reviewActionAt: string | null; reviewStatus: string }
interface ReviewRateSummary { total: number; complete: number; partial: number; none: number; score: number; rate: number | null; ratePct: number | null }
```

- `reviewAddWatchTime` envoie un lot de secondes lues (positif, au plus 1 200 par appel, 120 retenues par lot, total plafonné à 6 h). Les écrans n'ont pas à l'appeler eux-mêmes : le hook `useReviewWatchTime(containerRef, gameId)` (`src/hooks/useReviewWatchTime.ts`) le fait. Il est branché sur la page « Revoir » (`GameRecordingPanel`) et sur le lecteur Record (`RecordPlayerPage`), à la place de l'ancien `useShortReviewWatch`. Il n'envoie que le temps de lecture réel : une vidéo en pause, un saut ou un retour en arrière ne comptent pas. Les envois partent par lots d'environ 10 s de lecture, à la pause, quand la fenêtre est masquée et à la fermeture du lecteur. Il vide le cache `games:` quand la partie change de niveau.
- `reviewRate` : une complète compte 1, une partielle 0,5. `score` = complètes + 0,5 × partielles ; `rate` = score / total (entre 0 et 1) ; `ratePct` est arrondi. Sans portée, il couvre toutes les parties du joueur actif éligibles en session (`isSessionEligible`). `sessionId`, `gameIds` et `last` (les N plus récentes) se combinent. Les parties « à reviewer plus tard » comptent comme non reviewées. Pour l'affichage : `« {{ratePct}} % — {{complete}} complètes, {{partial}} partielles »`.

## Ce que Front doit encore faire (hors Back)

- Afficher le badge « Revue partielle » quand `reviewLevel === 'partial'`. Aujourd'hui, `isShortReview` affiche « Review courte » pour toute partie `reviewed` sans formulaire de review, ce qui inclut désormais des parties complètes : il faut passer à `reviewLevel`.
- Les comptes faits dans les écrans qui testent `g.review !== null` (`SessionInsightPanel` : « X parties en attente », « Toutes reviewées » ; `playerDossier` ; filtre « reviewed / unreviewed » de `recordPageCore`) doivent passer à `reviewLevelOf(...) !== 'none'`.
- Le « Taux de review » de `CoachingPatternCard` (`coaching.patterns.reviewRate`) doit lire `reviewRate()` et afficher le détail.

## Synchronisation et web

`watchedSec` et `reviewActionAt` sont des colonnes de `Game` : elles suivent la ligne dans `sync_records` sans changement côté Supabase (la synchro transporte toute la ligne, et une version plus ancienne de l'app ignore les colonnes qu'elle ne connaît pas). Il n'y a ni migration ni RLS Supabase. Le web app n'affiche pas le statut de review des parties personnelles : rien n'y change. Au lancement, le rattrapage remet en ordre les lignes reçues d'un autre appareil.
