# « Bilan des sessions » : contrat des données (Back → Front, 02/12)

La moyenne de **toutes les fiches de session d'équipe** d'un groupe, collective et par joueur, sur une période et une
source. Desktop et web, même forme, même cœur pur (`src/lib/sessionsReviewCore.ts`). Aucune migration, aucun appel Riot.
Base : les fiches elles-mêmes (`buildSessionCollective`, `buildPlayerSessionStats`), lancées une fois sur toutes les
parties gardées : chaque chiffre est calculé **exactement comme sur une fiche**.

## 1. L'appel

```ts
window.api.computeSessionsReview(groupId: string, opts: {
  source: 'all' | 'flex' | 'scrim' | 'tournament'
  period: 'all' | '30d' | 'split'
  refresh?: boolean            // ignore le cache de 5 min (bouton « Actualiser »)
}): Promise<SessionsReview>

window.api.onSessionsReviewProgress(cb: (p: { groupId: string; done: number; total: number }) => void): () => void
```

- Feature-detect : `typeof window.api.computeSessionsReview === 'function'`.
- `groupId` : le groupe actif (desktop et web). Droits : ceux des fiches (RLS, tout membre du groupe).
- **Vitesse sans lire moins** : les parties de session du groupe sont lues **une fois** (toutes, depuis toujours, par pages
  de 50 sessions en parallèle) et gardées 5 min. Changer la période ou la source ne relit rien : le calcul se refait en
  mémoire. Chaque résultat est gardé 5 min, et une lecture déjà en cours est attendue.
- Progression : `done` / `total` = pages de sessions lues. Garder les chiffres affichés jusqu'au nouveau résultat.

## 2. Filtres

- `period` : `all` = tout ce qui est stocké (les fiches existent depuis 11/2026 ; une partie sans date ne compte que
  là) ; `30d` = les 30 derniers jours ; `split` = la saison en cours, depuis le 1er janvier (comme Lot 13 § 5).
- `source` d'une partie : flex si file 440, sinon tournoi si l'événement de la session est un tournoi, sinon scrim.
- `sessions` du résultat = **la liste des sessions comptées** (au moins une partie dans la période et la source).

## 3. La forme

```ts
interface SessionsReview {
  source; period
  window: { from: number | null; to: number }   // ms, fin exclue ; from null pour « all »
  fetchedAt: string
  sessions: Array<{ id; title: string | null; eventKind: string | null; startsAt: number | null; games: number; sources: GameSource[] }>
  games: Array<GameRef & {
    source; win; remake; durationSec; side: 'blue' | 'red'; timeline: 'ready' | 'no-players' | 'no-timeline'
    goldLead: GoldLead | null                                      // at10 / at15 / at20, ahead15, lostWhileAhead (ligne par partie)
    blocks: { conversion: boolean; setup: boolean; deaths: boolean } // le résumé stocké a le bloc (même avec 0 élément)
  }>
  team: ReviewTeam | null      // null sans aucune partie exploitable
  players: ReviewPlayer[]
}

// Où un événement s'est passé : la session, le numéro de la partie DANS cette session (G1, G2…), son id et sa date.
interface GameRef { sessionId: string; gameIndex: number; gameId: string; playedAt: number | null }
interface Coverage { sessions: number; games: number }   // « N sessions · N parties » sous chaque chiffre
```

Les sessions vont de la plus ancienne à la plus récente, et les parties sont dans l'ordre à l'intérieur de chaque session.
Un remake reste dans `games` (`remake: true`) mais n'entre dans aucun chiffre, comme sur la fiche.

### 3.1 Équipe (`team`)

```ts
interface ReviewTeam {
  figures: SessionCollective sans `games`   // la fiche d'équipe, sommée sur la période
  n: { counted; objectives; objectivesTimeline; goldLead; conversion; setup; deaths; rules; kp }   // Coverage de chaque section
  events: {
    deaths: Array<DeathEvent & GameRef>          // chaque mort : phase (early / mid / late), zone (isolated / grouped / unknown), joueur, champion, tSec
    fights: Array<FightItem & GameRef>           // combats gagnés et l'objectif qui a suivi (conversion)
    setups: Array<SetupItem & GameRef>           // chaque objectif : wards posées et nettoyées dans la minute d'avant, pris / perdu / contesté
    crossmap: Array<CrossmapExample & GameRef>   // verdict, raison (justified), valeur traversée et valeur de l'objectif
  }
}
```

Tout ce que montre la fiche d'équipe, dans `figures` :
- les objectifs (dragons par type, Elder, Grubs, Herald, Baron, tours, et les « premiers »), avec `dragonsByType` et
  `elder` à `null` sans partie avec timeline ;
- l'avance en gold à 10, 15 et 20 min, les parties devant à 15 min et les parties perdues en menant ;
- la conversion des combats gagnés ;
- le setup par objectif ;
- les morts par phase × isolées / groupées / inconnues ;
- le KP par joueur ;
- les victoires par côté et par durée ;
- les règles : `figures.rules: RuleCounts`, la somme des parties, avec :
  - prio (par objectif, par côté et mid, jungle, support) ;
  - crossmap (avant et après 14:00, ressources, `justifiedBy` par raison, `examples`) ;
  - duo (morts ADC et support par faute, avant et après 14:00, avancées) ;
  - late game ;
  - win conditions ;
  - les contextes soloQ / équipe.
- **Les indicateurs de confiance (02/12)**, gardés par la somme :
  - `rules.positions` : `{ reads, spot, zone }`, pour dire « N positions sur M sont précises » ;
  - `rules.crossmap.uncertain` : les objectifs dont la contestation ne se prouve pas ;
  - `rules.crossmap.probable` : les verdicts lus sur des positions « probables ».

Les morts par catégorie : on filtre `events.deaths` sur `phase` et `zone`. Leur nombre égale les compteurs de
`figures.deaths`.

### 3.2 Joueurs (`players`)

Les membres, plus les invités et les essais, avec la clé `guest:<id>` (puuid vérifié, comme sur les fiches).

```ts
interface ReviewPlayer {
  memberId: string            // user id, ou guest:<id>
  guestId: string | null      // l'invité ou l'essai (le statut d'essai, le Front l'a déjà)
  displayName; role
  total: PlayerSessionTotals  // la fiche joueur sommée sur la période (y compris base, diffSeries, laneSummary)
  radar: RadarAxis[]; highlights: Highlights
  games: Array<GameRef & { timeline: 'ready' | 'no-players' | 'no-timeline' }>   // ses parties (« sans timeline : … »)
  n: { counted; timeline; vsOpponent; lane; objectives; rules; wards }   // Coverage
  events: {
    deaths: Array<PlayerEvent & GameRef>; kills: Array<PlayerEvent & GameRef>   // zone, early, isolated, autre champion, vodSeekSec
    objectives: Array<ObjectiveEvent & GameRef>        // participation, raison, prio, crossmap, crossed
    crossmap: Array<CrossmapExample & GameRef>
    badWards: Array<{ tSec; play; playAtSec } & GameRef>
  }
}
```

Dans `total`, tout ce que montre la fiche joueur :
- `base` : les stats moyennes par partie ;
- les morts avant 14 min, les morts isolées après 14 min, les kills isolés, les plates ;
- les écarts au vis-à-vis à 10 et 15 min et en fin de partie, et la courbe minute par minute (`diffSeries`) ;
- gold et XP comparés à la moyenne de l'équipe ;
- le résumé de lane et les objectifs par type ;
- `objectiveRules` : prio de sa lane, crossmap (son verdict), duo, late game, win conditions, et les indicateurs de
  confiance ci-dessus ;
- `wards` : `byPrecision` spot / zone / uncertain, zone, stance, deep, setup, bad ;
- `extras` ;
- les résumés des morts et des kills.

## 4. Totaux, moyennes, « pas de donnée »

- **Totaux** sur la période : les compteurs (objectifs, morts, kills, plates, `rules`, `objectiveRules`, `wards`).
  Pour une moyenne par partie, on divise par le `n.<section>.games` de la section. Les moyennes par partie ne sont
  pas précalculées : le dénominateur change selon la section.
- **Déjà des moyennes** :
  - `base`, `at10`, `at15`, `end`, `diffSeries`, `laneSummary` ;
  - les `…Pct` ;
  - `goldLead.avgAt…`, `setup.byKind.avgWards…`, `kp`.
- **Pas de donnée = `null`, jamais 0** :
  - une section sans partie qui l'a vaut `null`, avec un `n` à `{ sessions: 0, games: 0 }` ;
  - une partie dont le résumé stocké n'a pas le bloc (timeline, wards, règles) ne compte pas dans cette section, et le
    `n` le montre.

## 5. Limites, dites honnêtement

- **Exemples de crossmap** : le moteur en garde au plus 2 par verdict **et par partie**. Toutes les parties sont
  listées, mais ce ne sont pas tous les objectifs cédés. Les compteurs, eux, sont complets.
- **Mauvaises wards** : la fiche en garde au plus 3 par partie et par joueur. Le compteur `wards.bad` est complet.
- **Pas de wards d'équipe** : la fiche d'équipe n'en a pas, hors setup. Les wards sont par joueur (`players[].total.wards`).
  En sommant les joueurs, `setupObjectives` compterait deux fois le même objectif.
- **Résumés anciens** : le Bilan lit les résumés **stockés**. Sur le desktop, une fiche ouverte reconstruit sur la
  machine un résumé ancien, sans wards ou sans règles. Le Bilan ne le fait pas : ces parties manquent dans les sections
  concernées, et le `n` le dit.
- **Saison** : « all » inclut tout ce qui est stocké. Au passage à la saison 2027, « Split » repart du 1er janvier.
