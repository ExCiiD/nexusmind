# Lot 13 · Stats collectives : contrat des données (Back → Front, 01/12)

Maquette : `docs/design/refonte-ui/v2/38-stats-collectives.png` / `.html`. Direction : DIRECTION.md « Lot 13 ».
Desktop et web, même forme, même cœur pur. Aucune migration.

## 1. Un seul appel, une seule forme

```ts
window.api.computeCollectiveStats(teamId: string, opts: {
  source: 'all' | 'flex' | 'scrim' | 'tournament'
  period: '7d' | '30d' | 'split'
  minTogether?: number   // 2 à 5, 3 par défaut (la règle des stats flex d'aujourd'hui)
  refresh?: boolean      // ignore le cache de 5 min (bouton « Actualiser »)
}): Promise<CollectiveStats>

window.api.onCollectiveStatsProgress(cb: (p: { teamId: string; done: number; total: number }) => void): () => void
```

- Feature-detect : `typeof window.api.computeCollectiveStats === 'function'`. Les trois appels d'aujourd'hui
  (`computeTeamSynergyStats`, `computeCustomStats`, `computeCombinedStats`) restent, inchangés.
- `teamId` : comme aujourd'hui (l'équipe locale du groupe sur le desktop, l'id du groupe sur le web).
- Résultat gardé 5 min par (équipe, source, période, minTogether) : changer d'onglet ou revenir ne recalcule rien.
  Les corps de parties viennent du cache (MatchCache sur le desktop, LRU puis R2 sur le web) ; Riot seulement pour une
  partie absente.
- Progression (« Calcul… 46 parties sur 63 ») : `onCollectiveStatsProgress`, `done` / `total` = corps de parties lus.
  Les chiffres déjà affichés restent tant que le nouveau résultat n'est pas arrivé.

## 2. La forme `CollectiveStats` (`src/lib/collectiveStatsCore.ts`)

Elle **étend `TeamSynergyStats`** : `matchCount`, `players`, `fetchedAt`, `sources`… comme aujourd'hui, sur la période
et la source choisies. Le tableau Joueurs garde ses 23 colonnes (mêmes champs `averages` et `shares`).

```ts
interface CollectiveStats extends TeamSynergyStats {
  source: CollectiveSource
  period: CollectivePeriod
  window: { from: number; to: number }               // ms, fin exclue
  previousWindow: { from: number; to: number } | null // 7 j → les 7 j d'avant ; 30 j → les 30 j d'avant ; Split → null
  sources: { flex: number; scrim: number; tournament: number }   // parties comptées par source (barre « Parties »)
  team: TeamKpis                       // les 5 KPI
  previousTeam: TeamKpis | null        // les mêmes sur la période d'avant (null pour Split)
  weeks: TeamWeek[]                    // 8 semaines glissantes, la plus ancienne d'abord (courbes des KPI)
  players: CollectivePlayer[]
  reference: TeamReference | null      // § 4
}

interface TeamKpis {
  games: number; wins: number; losses: number
  winRate: number | null               // 0-100
  kda: number | null                   // (K + A) / D de l'équipe
  perGame: { kills: number; deaths: number; assists: number; wardsPlaced: number; wardsKilled: number } | null
  goldPerMin: number | null            // or de l'équipe (5 joueurs) par minute, ~2 000
  damagePerMin: number | null          // dégâts de l'équipe par minute
  visionPerGame: number | null         // score de vision de l'équipe par partie
  sources: { flex: number; scrim: number; tournament: number }
}

interface TeamWeek {                   // une semaine glissante de 7 jours (la dernière finit maintenant)
  from: number; to: number
  games: number; wins: number; winRate: number | null; kda: number | null
  goldPerMin: number | null; visionPerGame: number | null
}

interface CollectivePlayer extends SynergyPlayerStats {   // la ligne d'aujourd'hui, plus :
  visionPerMin: number | null          // VS / min (le repère n'existe que par minute, § 4)
  avgDurationSec: number | null        // durée moyenne de ses parties
  previous: SynergyPlayerStats | null  // sa ligne sur la période d'avant (écart ▲▼ par cellule) ; null pour Split
  weeks: PlayerWeek[]                  // 8 semaines : { from, to, games, wins, winRate, kda } (colonne « 8 sem. »)
  guestId: string | null               // un invité (Lot 12) : la ligne va sous le filet
}
```

- Les 8 semaines suivent la **source** choisie mais pas la période (toujours 8 semaines, même en « 7 j »).
- Une semaine sans partie : `games: 0`, `winRate` et `kda` à `null` (trou dans la courbe, pas un zéro).
- **Moins de 5 parties** (maquette) : le Front met la ligne en retrait sans teinte ni courbe ; les données arrivent.
- Écart d'un KPI : `team.x - previousTeam.x` (en points pour le WR). Pas d'écart quand `previousTeam` est `null`
  ou que la période d'avant a 0 partie.

## 3. Source et période

- `source` : `flex` = parties flex (440) où `minTogether` joueurs du roster sont du même côté (la règle d'aujourd'hui),
  avec les invités qui comptent (décision 1 du 30/11) ; `scrim` / `tournament` = les parties importées
  (`team_custom_games`, et locales sur le desktop) ; `all` = les trois.
- `period` :
  - `7d` / `30d` : les 7 / 30 derniers jours ; la période d'avant = les 7 / 30 jours juste avant ;
  - `split` : **la saison en cours** (depuis le 1er janvier). Le moteur n'a aucune date de split ; voir § 5.
- Les listes flex sont lues **par date** (depuis le début de la période d'avant ou des 8 semaines, le plus ancien), toutes
  les pages : jamais moins de parties qu'aujourd'hui (qui en lisait 100 par joueur).
- Une partie importée sans date compte dans « Split », pas dans 7 j / 30 j ni dans les semaines.

## 4. Repères par rôle (les 6 colonnes teintées)

```ts
interface TeamReference {
  source: 'emerald2' | 'lobbies'   // aujourd'hui : 'lobbies' seulement (voir plus bas)
  labelKey: string                  // clé i18n du libellé (« joueurs de ton niveau » pour 'lobbies')
  season: number; games: number
  roles: Record<'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT', RoleReference | null>
}
interface RoleReference {           // médianes du rôle
  kda: number | null; csPerMin: number | null; goldPerMin: number | null
  damagePerMin: number | null; kp: number | null   // kp en % (comme shares.kpPct)
  visionPerMin: number | null
}
```

- La ligne d'un joueur prend le repère de **son rôle au roster** (`role` de la ligne ; TOP/JUNGLE/MID/ADC/SUPPORT).
- Correspondance : KDA → `averages.kda` ; CS/M → `averages.csPerMin` ; G/M → `averages.goldPerMin` ; Dmg/M →
  `averages.damagePerMin` ; KP → `shares.kpPct` ; VS → **`visionPerMin`** (pas `averages.visionScore`).
- Teinte (maquette) : écart relatif `(valeur − repère) / repère`, rien sous ± 5 %, `win` au-dessus, `grave` en dessous.
- **Ce qui manque, dit honnêtement :**
  - Le moteur n'a **pas encore de table Émeraude II** : la seule table de la saison est `lobbies`, les parties classées
    solo des lobbies suivis (1 787 parties, Émeraude / Diamant en pratique), libellée « joueurs de ton niveau ». Le
    Front affiche `labelKey`, jamais « Émeraude » en dur. Source proposée pour l'Émeraude : le mode `emerald2` de
    `scripts/build-rank-reference.ts` (un échantillon Émeraude II lu une fois par patch par l'API Riot gratuite) ; dès
    qu'il est construit, `reference.source` passe à `'emerald2'` sans changement Front.
  - La table n'a pas de **VS par partie**, seulement par minute : d'où `visionPerMin` sur chaque ligne.
  - Ces repères sont en **SoloQ** : un écart en flex ou en scrim se lit avec cette réserve (à dire dans l'infobulle).

## 5. Limites et questions ouvertes

- « Split » = la saison en cours tant que le moteur n'a pas les dates des splits 2026. Si l'utilisateur veut le vrai
  split, il faut une petite table de dates (pas de migration : une constante par saison).
- Les invités sont dans le tableau comme sur la page actuelle (clé `guest:<id>` sur le web ; sur le desktop, membre de
  l'équipe locale) : `guestId` les signale.

## 6. Moyennes des fiches de session (décision du 02/12)

> La page « Bilan des sessions » a son propre appel, plus complet : chaque champ des deux fiches, les listes
> d'événements, la couverture par chiffre et la période « all ». Voir `docs/contracts/bilan-sessions.md`. Ce § 6 reste
> le résumé affiché dans Stats collectives.

`CollectiveStats.sessionSheets: SessionSheets | null` : les chiffres des **fiches de session d'équipe** que Stats
collectives n'affiche pas encore, sur **toutes les parties de session** de la période et de la source (mêmes calculs
que les fiches : `buildSessionCollective` et `buildPlayerSessionStats`). Lu en base (`team_session_games`, avec le
match et le résumé de timeline stockés), en parallèle du reste, sans appel Riot. `null` sans partie de session.

Source d'une partie de session : flex (file 440), sinon tournoi si l'événement de la session est un tournoi, sinon
scrim.

```ts
interface SessionSheets {
  sessions: number; games: number
  team: SheetTeamFigures | null    // SessionCollective sans la liste par partie ni le KP (déjà dans le tableau)
  players: SheetPlayerFigures[]
}
interface SheetPlayerFigures {
  sheetMemberId: string            // clé des fiches : user id, ou guest:<id>
  memberId: string | null          // la ligne de `players` (par puuid vérifié), null si absente du tableau
  displayName: string; role: string; gamesCounted: number
  total: PlayerSessionTotals sans `base` (déjà dans le tableau) ni `diffSeries` (courbe par minute d'une fiche)
}
```

**La liste affichée (nouvelle sur la page) :**
- Équipe (`team`) :
  - objectifs : dragons (par type), Elder, Grubs, Herald, Baron, tours, et les « premiers » (sang, tour, dragon,
    Herald) ;
  - avance en gold à 10, 15 et 20 min ; parties devant à 15 min ; parties perdues en menant ;
  - conversion des combats gagnés en objectif ;
  - setup avant objectif (pris, perdus, contestés ; wards posées) ;
  - morts par phase (early, mid, late), isolées ou groupées ;
  - règles d'objectif (prio, crossmap…) : `rules` ;
  - victoires par côté (bleu, rouge) et par durée (courte, moyenne, longue).
- Par joueur (`players[].total`) :
  - morts avant 14 min, morts isolées après 14 min, kills isolés, plates ;
  - écarts au vis-à-vis à 10 et 15 min et en fin de partie (CS, gold, XP) ;
  - gold et XP comparés à la moyenne de l'équipe ;
  - résumé de la phase de lane, objectifs, règles d'objectif, extras, résumé des morts et des kills.

**Totaux ou moyennes :**
- Les compteurs sont des **totaux** sur la période : objectifs, morts, kills, plates, `rules`, `objectiveRules`.
  Pour une moyenne par partie, diviser par `gamesCounted` (équipe ou joueur), ou par `gamesWithTimeline` pour un
  chiffre qui vient de la timeline.
- Les écarts `at10`, `at15`, `end` et les `…Pct` sont **déjà des moyennes**.
- Un chiffre de timeline vaut `null` quand aucune partie n'a de timeline (jamais 0).

## 7. « Exclure les flex » (décision du 02/12)

Pour la source `all` seulement, `CollectiveStats.withoutFlex: CollectiveStats | null` est **la même forme sans les
parties flex** (KPI, période d'avant, semaines, lignes, fiches de session). Elle est calculée sur les parties déjà
chargées : **aucune requête de plus**, rien à rappeler. Le bouton bascule simplement entre `res` et
`res.withoutFlex`. Le repère par rôle est le même. `withoutFlex` vaut `null` pour les autres sources et à l'intérieur
de lui-même.
