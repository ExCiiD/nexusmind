# Contrat — données des écrans de la refonte v2

Back-end, 30/11/2026. Demande du Chief : les données dont les écrans v2 ont besoin (maquettes validées dans
`docs/design/refonte-ui/v2/`, liste de Front). Aucune interface n'est livrée ici.

Le coût en gold des erreurs, la courbe de gold et les percentiles de rang sont livrés par le Moteur : voir la section
« Or » en fin de fichier.

## Fichiers

| Rôle | Fichier |
|---|---|
| Types de `window.api` | `src/lib/refonteData.ts` (`RefonteDataApi`, ajouté à `AscendAPI`). `lookupRiotAccount` reste déclaré dans `src/lib/ipc.ts` |
| Calculs purs, testés | `src/lib/playerProgressCore.ts`, `src/lib/dashboardExtrasCore.ts`, `src/lib/riotAccountPreviewCore.ts`, `src/lib/lobbyFormCore.ts`, `src/lib/teamHomeCore.ts`, `src/lib/statsNightCore.ts` |
| Lectures Supabase partagées | `src/lib/dashboardExtrasData.ts`, `src/lib/lobbyFormData.ts`, `src/lib/teamHomeData.ts`, `src/lib/statsNightData.ts` |
| Desktop | `electron/main/refonteData.ts`, `electron/main/ipc/refonte.ipc.ts`, preload |
| Web | `web/src/refonteDataWeb.ts`, branché dans `web/src/api.ts` ; `getQueueIdsSince` et `getSummonerByPuuid` dans `web/src/riotWeb.ts` |
| Tests | `tests/unit/playerProgressCore.test.ts`, `dashboardExtrasCore.test.ts`, `riotAccountPreviewCore.test.ts`, `lobbyFormCore.test.ts`, `teamHomeCore.test.ts`, `statsNightCore.test.ts` |

Ni migration ni edge function : rien à relire pour Cyber côté base.

## API (`window.api`, desktop et web)

| Méthode | Renvoie | Écrans |
|---|---|---|
| `progressGet(query?)` | `ProgressData` | Tableau de bord, Statistiques, Labo d'erreurs |
| `dashboardNextScrim(groupId)` | `NextScrimAvailability \| null` | Tableau de bord (bloc Équipe) |
| `reviewStreakGet()` | `ReviewStreak` | Tableau de bord (bloc Progrès) |
| `lookupRiotAccount(gameName, tagLine, region)` | `RiotAccountPreview \| null` | Onboarding, carte « Compte trouvé » |
| `lobbyFormGet(groupId, { refresh? })` | `LobbyForm` | Lobby d'équipe, sous chaque carte (§ 6) |
| `statsNightGet(query?)` | `StatsNight` | Statistiques, nouvelles vues « Stats nuit » (§ 8) |
| `teamHomeGet(groupId, { refresh? })` | `TeamHome` | Accueil web : « Forme de l'équipe », « Erreur d'équipe la plus coûteuse » (§ 7) |

`query` (tous les champs sont facultatifs) :
- `puuid` : un des comptes du joueur ; absent = tous ses comptes (chip « Compte ») ;
- `queue` : `'soloq' | 'flex' | 'both'` (défaut `both`) ;
- `role` : `TOP | JUNGLE | MIDDLE | BOTTOM | UTILITY` ;
- `patch` : `"16.23"` ;
- `champion` : id Data Dragon ;
- `window` : de 10 à 50, défaut 20 (« 20 dernières parties »). La tendance lit deux fois cette fenêtre.

Toutes les données couvrent **la saison en cours seulement** (depuis le 1er janvier UTC), en ranked solo et flex.
Les remakes (moins de 5 min) ne comptent jamais.

## 1. « Ta base » par indicateur (`ProgressData.indicators`)

Un `IndicatorStat` par indicateur, dans cet ordre : `winrate`, `kda`, `csPerMin`, `goldDiff15` (écart de gold à 15:00
face au vis-à-vis de lane), `visionPerMin`, `deathsBefore15` (morts avant 15:00) et `score` (score de la partie, de 0
à 10).
- `base` : `{ median, p25, p75 }` sur les `window` dernières parties. La barre de la maquette va de p25 à p75. Pour
  `winrate`, c'est le taux (0 à 1), et les trois valeurs sont égales.
- `value` : la moyenne de la fenêtre (le taux pour le winrate). C'est la colonne « Toi ».
- `last` : la valeur de la dernière partie. Le Tableau de bord affiche « 8,1 CS/min, ta base 7,4 » avec `last` et
  `base.median`.
- `n` : le nombre de parties qui ont une valeur. `goldDiff15` et `deathsBefore15` demandent la timeline ;
  `goldDiff15` demande aussi un vis-à-vis et une partie d'au moins 15 min. Sinon, la valeur est `null` et n'est pas
  comptée.

## 2. Tendances (`IndicatorStat.trend`, `ProgressData.mistakes[].trend`)

`Trend` = `{ direction, better, recent, previous, nRecent, nPrevious, threshold }` :
- `recent` est la moyenne des `window` dernières parties ; `previous` celle des `window` d'avant.
- `direction` vaut `'up'` ou `'down'` quand l'écart atteint le seuil, `'stable'` en dessous. Il vaut `'unknown'`
  quand l'une des deux fenêtres a moins de 5 parties.
- `better` dit si le changement est un progrès : moins de morts ou d'erreurs en est un. Il vaut `null` si la tendance
  est stable ou inconnue. Pour la couleur, « en hausse » en vert veut dire `better === true`, pas `direction === 'up'`.
- Seuils (`threshold`) : winrate 0,05 (5 points), KDA 0,3, CS/min 0,3, gold à 15:00 150 g, vision par min 0,1, morts
  avant 15:00 0,3, score 0,3, erreurs 0,2 par partie.
- `series` (sparkline) : une valeur par partie, de la plus ancienne à la plus récente, sur les deux fenêtres. Elle
  vaut `null` pour une partie sans valeur.

Erreurs (`ProgressData.mistakes`, une ligne par tag, la plus fréquente d'abord) :
- `gamesWith` / `games` : la colonne « Parties », par exemple « 11 / 20 » ;
- `perGame` : la colonne « Par partie » ;
- `trend.previous` : « Ta base » (le taux de la fenêtre d'avant) ;
- `series` : le nombre d'erreurs par partie.

Seules les parties importées dans Ascend ont des erreurs suivies. Une partie non importée est laissée de côté ; elle
n'est pas comptée comme propre. Pour « Morts sans vision 1,1 → 0,7 » (bloc Progrès), utiliser `trend.previous` →
`trend.recent` du tag.

## 3. Statistiques (`ProgressData.stats`, `patches`)

- `stats.leadAt15` : `ahead` (écart de gold à 15:00 > 0) et `behind` (< 0), chacun `{ n, wins, winRate }`. Les
  parties à égalité sont comptées dans `even`, celles sans donnée dans `unknown`. C'est la phrase « Quand tu es
  devant à 15:00, tu gagnes 78 % ; derrière, 31 % ».
- `stats.points` : un point par partie avec un écart de gold (`goldDiff15`, `win`, `matchId`, `playedAt`). C'est le
  nuage « Avance à 15:00 et résultat ».
- `stats.byDuration` : `under25` (moins de 25 min), `25to32` et `over32` (32 min et plus), chacun avec n.
- `stats.afterTwoLosses` : les parties de la fenêtre jouées juste après deux défaites de suite, plus leurs
  `matchIds` (« Voir les 7 parties »). « De suite » veut dire au plus 3 h entre la fin d'une partie et le début de la
  suivante, donc dans la même séance. Les deux défaites peuvent être plus anciennes que la fenêtre.
- `patches` : les patchs de la saison, du plus récent au plus ancien, avec leur nombre de parties. On les compte
  avant le filtre patch, pour garder toutes les options du filtre.
- `games`, `window`, `lastGame` (la dernière partie du filtre) et `fetchedAt`.

## 4. Tableau de bord

`dashboardNextScrim(groupId)` renvoie le prochain match du groupe (scrim ou tournoi) dans les 14 jours, ou `null` :
- `event` : `{ id, kind, title, startsAt, endsAt, opponentName, boFormat }`. Il donne « Mer. 21:00 contre Kryptos,
  Bo3 » ;
- `available` / `total` : « 4 joueurs sur 5 disponibles » ;
- `players[]` : `{ userId, displayName, role, state }`, avec `state` parmi :
  - `available` : il a dit « présent », ou il est libre sur tout le créneau ;
  - `unavailable` : il a dit qu'il ne peut pas, ou il a marqué la journée indisponible ;
  - `partial` : il est libre ce jour-là, mais pas sur tout le créneau ;
  - `unknown` : il n'a rien dit (« Il manque la dispo de Nyx (support) ») ;
- les joueurs suivis sont les mêmes que sur le planning : les titulaires du roster publié (`fromRoster: true`), sinon
  tous les membres qui jouent ;
- la grille de disponibilités est lue dans le fuseau du poste, comme le planning.

`reviewStreakGet()` renvoie `{ weeks, minPerWeek: 3, thisWeek, since }` (« Série : 3 semaines avec 3 reviews ou
plus ») :
- une review est une review complète (`reviewProgress`) : une action sur la partie, ou une review écrite. Elle compte
  à la date de sa première trace ;
- les semaines commencent le lundi, dans le fuseau du poste ;
- la semaine en cours ne casse pas la série tant qu'elle n'a pas atteint le seuil. Elle s'y ajoute dès qu'elle
  l'atteint.

## 5. Onboarding : `lookupRiotAccount`

`RiotAccountPreview` = `{ gameName, tagLine, profileIconId, rank, roles, rankedGames }` :
- `rank` : par exemple « EMERALD II », `null` sans classement solo ;
- `rankedGames` : victoires + défaites en solo, compteurs que Riot remet à zéro chaque saison ;
- `roles` : les lanes des 10 dernières parties classées solo de la saison, la plus jouée d'abord ;
- `null` : ce Riot ID n'existe pas (Riot répond 404 ou 400) ; les autres erreurs sont rejetées.

Tout passe par le proxy Riot existant, jamais avec une clé côté client. Coût d'une recherche trouvée : 1 requête
account, puis en parallèle 1 summoner, 1 league et 1 liste d'ids, puis 10 corps de parties au plus (le cache local
sur le desktop, l'R2 du proxy sur le web, en premier). Une recherche est gardée 10 min par Riot ID (casse et espaces
ignorés) et serveur. Un compte introuvable est gardé 1 min, pour que le joueur qui vient de le créer le trouve. Deux
recherches identiques en même temps n'en font qu'une, et un échec n'est pas gardé.

## Vitesse, sans réduire les données

- Les parties : une liste d'ids par compte et par file, saison en cours, 100 ids au plus. Elle est gardée 5 min et
  partagée tant qu'elle est en cours.
- Les parties sont lues 6 à la fois, en alternant les comptes et en partant de la plus récente. La lecture s'arrête
  dès qu'il y a deux fenêtres de parties qui passent le filtre.
- Desktop : corps et timeline viennent d'abord de `MatchCache`. Les manquants viennent de Riot via le proxy, puis sont
  gardés. Web : LRU de l'onglet (partagé avec les stats d'équipe), puis le magasin R2 du proxy.
- La timeline (400 à 700 Ko) n'est lue que pour une partie qui passe le filtre (saison, file, rôle, champion).
- Chaque partie, une fois lue, est gardée en mémoire (2 000 au plus sur le desktop). Changer de filtre ou d'écran ne
  relit rien. Une partie sans timeline n'est pas gardée, pour que la timeline soit retentée.
- Deux appels identiques en même temps n'en font qu'un (desktop).

## Particularités du web

Le web n'a pas de base locale :
- **comptes** : le Riot ID vérifié du joueur dans ses groupes, plus les comptes liés synchronisés depuis le desktop
  (`sync_records` Account). Sans aucun des deux, `progressGet` renvoie 0 partie ;
- **erreurs et reviews** : les lignes synchronisées du joueur (`sync_records` Game, Review, Mistake, MistakeTag),
  toujours filtrées sur son propre `user_id` (la RLS seule ne suffit pas) ;
- **disponibilités et calendrier** : les mêmes lectures que le desktop.

## Erreurs

- `progressGet` : sans compte, `games: 0`. Une partie illisible est sautée, une liste d'ids en échec compte comme
  vide.
- `dashboardNextScrim` : les erreurs Supabase habituelles. Un groupe sans roster publié prend ses membres.
- `lookupRiotAccount` : `null` pour un compte introuvable, sinon l'erreur Riot (par exemple `rate-limited`). La carte
  affiche alors l'état d'erreur prévu.

## 6. Lobby d'équipe : sous chaque carte (v2/27-lobby-desktop.png, 30/11)

`lobbyFormGet(groupId)` renvoie un `LobbyForm` :
- `players[]` : une ligne par joueur du roster qui a un compte Riot vérifié, membre ou invité. Chaque ligne contient :
  - `key` (= `RosterEntry.key`), `kind`, `userId` ou `guestId` ;
  - `champions` : les 3 plus joués, le plus joué d'abord. Chacun a la forme `{ champion, games, wins }`, avec
    l'id Data Dragon du champion. La carte affiche les deux premiers (« Ornn · K'Sante ») ;
  - `lastResults` : les 5 derniers résultats, `'W'` ou `'L'`, du plus récent au plus ancien. L'interface FR
    affiche V / D ;
  - `kda` : (kills + assists) / morts sur les 20 dernières parties, à une décimale, `null` sans partie. Les
    totaux `kills`, `deaths` et `assists` sont fournis aussi ;
  - `games` : le nombre de parties en équipe de la saison.
- `team` : `{ games, wins, lastResults, matchIds }`, avec les 10 derniers résultats et leurs ids, dans le même ordre. Il sert à « forme d'équipe : 7 victoires
  sur les 10 dernières parties ensemble ».
- `unresolved` : les joueurs du roster sans compte vérifié (invité pas encore résolu, membre sans Riot ID vérifié).
  Leur carte reste sans chiffres.
- `fetchedAt`.

Une **partie en équipe** est une ranked flex (440) de la saison en cours, d'au moins 5 min, où au moins 3 joueurs du
groupe (membres et invités) sont du même côté. La règle est la même que pour les stats d'équipe et la détection des
invités. Les joueurs sont reconnus au puuid, jamais au pseudo. Toutes les cartes viennent donc des mêmes parties.

**Droits** : n'importe quel membre du groupe peut lire, car le roster est lu sous RLS. Un non-membre ne voit personne.
Aucune écriture, ni migration ni edge function.

**Riot et vitesse** :
- 1 liste d'ids flex par joueur suivi (saison, 100 au plus), passée par le proxy et gardée 5 min ;
- seules les parties listées par 3 joueurs ou plus sont lues. Les corps viennent d'abord de `MatchCache` sur le
  desktop, du LRU de l'onglet puis du R2 du proxy sur le web ;
- le résultat est gardé 5 min par groupe, et deux appels en même temps n'en font qu'un ;
- `{ refresh: true }` (bouton Actualiser) relit les listes ;
- si la liste d'un joueur échoue, seules les parties de ce joueur manquent ;
- coût : 0 €. Les requêtes restent dans le budget du proxy, sans ressource nouvelle.

## 7. Accueil web : forme et erreur d'équipe (v2/29-web-coque-accueil.png, 30/11)

`teamHomeGet(groupId)` (web et desktop) renvoie un `TeamHome` :
- `form` : `{ games, wins, losses, lastResults }`, sur les 10 dernières parties ensemble, du plus récent au plus
  ancien. Il donne « 7 V · 3 D sur les 10 dernières parties ensemble » et les pastilles (V / D en FR). Les parties
  ensemble suivent la règle du § 6 (flex de la saison, 3 joueurs du groupe ou plus du même côté). Ce sont les mêmes
  données que `lobbyFormGet`, gardées 5 min par groupe.
- `costliestMistake` : l'erreur récurrente la plus coûteuse de l'équipe sur ces 10 parties, ou `null` si aucune
  n'apparaît dans 2 parties au moins. Ses champs :
  - `tagSlug`, `label` : « Objectif cédé sans vision » ;
  - `gamesWith` / `games` : « 6 fois sur 10 parties ». `games` ne compte que les parties dont les données sont
    lisibles (voir `coverage`) ;
  - `occurrences`, et `players` (le nombre de joueurs qui l'ont faite) ;
  - `avgGold` : « −740 g en moyenne », la moyenne des coûts connus. `totalGold` est la somme ;
  - `rankedBy` : `'gold'` quand le classement a pu utiliser le coût en or du Moteur, `'frequency'` sinon
    (classement par nombre de parties, puis d'occurrences). Avec `'frequency'`, `avgGold` vaut `null` : afficher
    « 6 fois sur 10 parties » sans le montant.
- `coverage` : `{ playersRead, players }`. Les erreurs sont lues dans les données synchronisées des joueurs
  (`sync_records`), avec les droits existants : chacun lit les siennes, et celles des autres selon leur consentement de
  partage. Quand `playersRead < players`, l'écran indique « d'après N joueurs sur M ». Il ne présente pas un compte
  partiel comme celui de toute l'équipe.
- `fetchedAt`.

**Coût en or** : le Moteur calcule `gold` sur le poste, dans un cache local qui n'est pas synchronisé (section « Or »
ci-dessous). Le web ne peut donc pas le lire aujourd'hui. Le chargement lit déjà `gold` sur chaque erreur
synchronisée (`data->gold` de la ligne Mistake). Le jour où le Moteur l'y écrit, le classement passe tout seul à
`'gold'`, sans changer cette API. En attendant : l'erreur la plus fréquente, comme demandé.

**Droits** : n'importe quel membre du groupe peut lire. Le roster et les parties sont lus sous RLS, les erreurs selon le
partage de chaque joueur. Aucun droit nouveau, ni migration ni edge function.

**Riot et vitesse** : 0 requête de plus que le § 6, qui est réutilisé et gardé en cache. Ensuite viennent 3 lectures
Supabase filtrées côté serveur : les parties des 10 matchs, leurs erreurs, puis leurs tags, sur les seules colonnes
utiles. Coût : 0 €.

## 8. Stats nuit (30/11)

Pour frontend-scout-progress. Mandat du Chief du 30/11 (« plus de stats »), dans l'esprit de l'outil de suivi
post-game. Le Moteur garde l'or, la timeline et les conditions de victoire (section « Or ») ; rien de tout cela n'est
recalculé ici. Partage annoncé au Moteur le 30/11.

`statsNightGet(query?)` (desktop et web) prend les filtres de `progressGet` (`puuid`, `queue`, `role`, `patch`,
`champion`), sans `window`, et un `groupId` facultatif pour les synergies. Il renvoie un `StatsNight` calculé sur
**toutes les parties classées de la saison** (solo et flex), pas seulement les 20 dernières.

Chaque vue utilise la même ligne de chiffres, `PerfLine` : `{ games, wins, winRate, kda, csPerMin, visionPerMin, score }`.
Le KDA est calculé sur les totaux. Le score va de 0 à 10, en moyenne sur les parties notées.

- **`pool`**, le pool de champions : une ligne par champion, le plus joué d'abord, avec `PerfLine` et
  `lastPlayedAt`. On y trouve aussi :
  - `trend` : le winrate de ses 10 dernières parties contre les 10 d'avant (seuil 10 points, 5 parties au moins de
    chaque côté, sinon `'unknown'`) ;
  - `scoreTrend` : la même comparaison sur le score (seuil 0,5).

  Les tendances ont la forme `Trend` du § 2 : colorer avec `better`.
- **`roles`**, par rôle : `PerfLine`, `share` (la part des parties de la saison) et `goldDiff15` (la moyenne des
  parties qui en ont un). Le filtre rôle ne s'applique pas à cette vue, sinon elle n'aurait qu'une ligne.
- **`time`**, par moment, d'après l'heure de **début** de la partie dans le fuseau du poste :
  - `byHour` : de 0 à 23 ;
  - `byWeekday` : de 1 (lundi) à 7 (dimanche) ;
  - `byDayPart` : `night` (0-6 h), `morning` (6-12 h), `afternoon` (12-18 h), `evening` (18-24 h).

  Les cases vides sont absentes.
- **`sitting`**, par longueur de séance. Une séance est une suite de parties avec moins d'1 h entre la fin de l'une
  et le début de la suivante.
  - `sittings` et `meanLength` : le nombre de séances et leur longueur moyenne.
  - `byPosition` : `PerfLine` de la 1re partie d'une séance, de la 2e, et ainsi de suite ; la 5e regroupe les
    suivantes.
  - `dropAt` : la première position dont le winrate est **10 points ou plus** sous celui des parties qui la
    précèdent, avec 5 parties au moins à cette position. Il vaut `null` si aucune baisse n'est visible. C'est la
    phrase « ton niveau baisse à partir de la 4e partie d'affilée ».
- **`duo`**, la synergie duo, seulement avec `groupId`. Pour chaque joueur du roster (membre ou invité, avec un
  puuid) sauf moi, mes parties classées où il était **dans mon équipe**, solo en duo ou flex : `PerfLine` (mes
  chiffres) et `withWinRateDelta` (mon winrate avec lui moins mon winrate global). Le plus joué d'abord ; une ligne
  n'apparaît qu'à partir d'une partie ensemble.
- **`teamPairs`**, la synergie d'équipe, seulement avec `groupId` : chaque paire de joueurs dans les parties en
  équipe du § 6 (flex, 3 joueurs du groupe ou plus du même côté). Chaque paire a la forme `{ a, b, games, wins,
  winRate }`, avec `a` et `b` les `RosterEntry.key`, triées la plus jouée d'abord. La même liste est dans
  `LobbyForm.pairs`.
- **`objectives`**, les objectifs tenus par semaine : `{ week, met, partial, total, rate }`, `week` étant le lundi
  de la semaine, de la plus ancienne à la plus récente, saison en cours. Ce sont les objectifs jugés en review :
  l'objectif fondamental de la session (`objectiveRespected`, seulement si la session en avait un) et chaque objectif
  écrit (`yes`, `no` ou `partial`). `met` compte les `yes` et les objectifs tenus ; un `partial` ne compte que
  dans `partial`. « n/N objectifs tenus » s'écrit `met` / `total`. Une semaine sans objectif jugé est absente.
- `games` (les parties qui passent le filtre) et `fetchedAt`.

**Sources** :
- les parties : les listes d'ids de la saison de chaque compte (solo, flex et clash, 10 pages au plus par file,
  gardées 5 min), puis seulement les **corps** des parties, sans timeline. Les vues de la saison n'ont pas besoin de
  l'or : seul `roles[].goldDiff15` utilise les lignes complètes déjà lues par `progressGet`. Desktop : `MatchCache`
  d'abord. Web : le LRU de l'onglet, puis le R2 du proxy. Chaque partie lue est gardée en mémoire, donc un second
  appel ne relit rien ;
- les objectifs : la base locale sur le desktop. Sur le web, les reviews synchronisées du joueur
  (`sync_records` Review, Game, Session), filtrées sur son propre `user_id` ;
- la synergie : le roster sous RLS et le § 6 (gardé en cache).

**Coût** : 0 €. Une saison de 300 parties, c'est 6 listes d'ids, puis 300 corps la première fois seulement. Les corps
passent par le proxy, dans son budget de 300 requêtes par minute (R2 d'abord sur le web), et sont ensuite en cache.
Ni migration ni edge function.

**Correctif inclus** (`progressGet`) : une partie hors du filtre courant était gardée sans timeline et pouvait ressortir
ensuite sans or à 15:00 quand un autre filtre l'incluait. Les lignes sans timeline sont maintenant gardées à part,
desktop et web.

## Or (Moteur, 29/11/2026)

Session Engine, d'après le rapport `docs/moteur/engine-reports/2026-11-29-refonte-v2-gold.md` (7 décisions du 29/11 dans
`docs/DECISIONS.md`). Tout est calculé sur le poste, depuis le match et la timeline déjà en cache : aucune requête Riot,
aucun hébergement, saison en cours seulement.

### Fichiers

| Rôle | Fichier |
|---|---|
| Gravité et coût en or (pur) | `src/lib/microReview/mistakeTiers.ts` (`TIER_VERSION` 3) |
| Moments de la partie, courbe d'or (pur) | `src/lib/microReview/gameMoments.ts` |
| Références de rang (pur) | `src/lib/rankReferenceCore.ts`, `src/lib/rankReference.ts`, table `src/lib/rankReference.json` |
| Radar en percentiles | `src/lib/fundamentalsRadarCore.ts` (`buildFundamentalsRadar`, 4e paramètre) |
| Desktop | `electron/main/mistakeTiers.ts` (colonne locale `gold`), `electron/main/gameMoments.ts`, canal `mistake:game-moments`, preload `getGameMoments` |
| Scripts | `scripts/build-rank-reference.ts` (table), `scripts/calibrate-gold-moments.ts` (calibrage) |
| Tests | `tests/unit/mistakeTiers.test.ts`, `gameMoments.test.ts`, `rankReference.test.ts`, `winCondition.test.ts` |

Ni migration Supabase ni edge function. Le cache `MistakeTierCache` est local et dérivé (jamais synchronisé) : la colonne
`gold` s'y ajoute en place, et le passage à la version 3 recalcule toutes les gravités au premier affichage.

### 1. Gravité d'une erreur

Les ids des tiers restent, leur sens change. Les mots v2 sont dans `SEVERITY_OF_TIER` :

| id (`tier`) | Mot v2 | Glyphe | Règle |
|---|---|---|---|
| `fatal` | fatale | `??` | coût ≥ F(t), ou première erreur d'une chute de 3 minutes de la courbe d'équipe (snowball) |
| `critical` | grave | `?` | coût ≥ 0,45 F(t) |
| `medium` | moyenne | `?!` | coût ≥ 0,2 F(t) |
| `trivial` | anodine | `·` | coût < 0,2 F(t), garbage time (dès 20:00), ou moyenne après la propre fatale du joueur |

- F(t) : 700 g jusqu'à 5:00, puis linéaire jusqu'à 1 600 g à 25:00, puis jusqu'à 3 000 g à 35:00, plat ensuite.
- `severityThresholds(sec)` donne les seuils de l'aide (« Seuils des glyphes »), arrondis à 5 g. Par exemple 10:00 →
  925 / 415 / 185, 25:00 → 1 600 / 720 / 320, 35:00 → 3 000 / 1 350 / 600.
- Retard de base et or non dépensé prennent la gravité de ce qu'ils ont causé (`chainId`, `chainRole`), comme avant.
- Le ×2 du leader (`weight`, `weightReason`) ne change pas.
- **Abandonné** : la règle « critique » de lane (V1-V4 du 28/11). Les raisons `lane-gap`, `lane-snowball` et `deficit`
  ne sont plus produites. Elles restent dans le type pour les anciennes données, mais n'ont plus besoin de texte.
- `tierReason.kind` vaut `team-gap` pour toute gravité mesurée, anodine comprise, avec `gold`, `minutes` et `parts`
  (le détail du coût). Les autres raisons sont `team-snowball`, `precedes`, `garbage` et `after-fatal`.

### 2. Coût en or d'une occurrence

`gold` est un nouveau champ des occurrences. Il apparaît dans le Labo (`MistakeOccurrence.gold`), dans
`listMistakesByGame`, et dans `listDetectedMistakes` (`DetectedMistake.gold` et `tier`).

- La valeur est un entier ≥ 0 : ce que l'erreur a coûté à l'équipe.
- `null` veut dire inconnu : pas de timeline, ou erreur manuelle sans heure.
- La gravité peut changer sans toucher à l'or. Une erreur en garbage time devient anodine mais garde son `gold`.
- Labo, coût moyen d'un tag : la moyenne des `gold` connus de ses occurrences.
- Coût par partie : `goldLost(results)`, où une chaîne ne compte qu'une fois.
- Les anodines comptent dans le coût, pour 0 g le plus souvent. Les occasions manquées n'y comptent jamais.

### 3. Moments de la partie : `getGameMoments(gameId)` (desktop seulement)

Renvoie un `GameMomentsBlock`, ou `null` quand la partie n'a pas de timeline de la saison :

```ts
{
  v: 1,
  moments: GameMoment[],      // triés par heure
  top: string[],              // clés des 3 moments les plus forts en or absolu (erreurs et bons moments), dans l'ordre du temps
  goldCurve: { tSec, gap }[], // écart d'or de l'équipe, nous − eux, or seul (pas d'XP) : un point par minute + la fin de partie
  goldLost: number,           // or perdu sur ses erreurs (chaîne une fois)
  goldWon: number,            // or apporté par les bons moments
}
GameMoment = {
  key, tSec,
  kind: 'mistake' | 'good' | 'missed',
  severity: 'fatale' | 'grave' | 'moyenne' | 'anodine' | null, // null pour good / missed, ou si la gravité est inconnue
  gold,        // signé : − coût d'une erreur, + gain d'un bon moment, 0 pour une occasion
  tagSlug,     // erreur : son tag ; good : 'fight-won' ; missed : 'objective-free' | 'objective-no-trade'
  weight?: 2,  // ×2 du leader (erreurs)
  objective?,  // missed : 'dragon' | 'elder' | 'grubs' | 'herald' | 'baron'
  fight?: { kills, teamKills, teamDeaths }, // good
  recordingId: string | null,
  clipSec: number | null,
}
```

- **Bon moment `!`** : un fight (des kills à moins de 20 s les uns des autres) où le joueur fait au moins un kill. Le
  net en or pour son équipe doit atteindre F(t) : on compte le coût des morts adverses, moins celui des nôtres. C'est
  environ 1,5 par partie.
- **Occasion manquée `○`**, objectifs seulement (« kill possible » n'est pas prouvable) :
  - `objective-no-trade` : un objectif ennemi lâché sans crossmap ;
  - `objective-free` : un objectif en place, au moins deux adversaires morts pendant 20 s, et aucun de nous dans la
    fosse dans les 40 s.

  Le garbage time est exclu, et il en faut une au plus par objectif.
- **Vidéo** : `recordingId` et `clipSec` ne sont renseignés que quand l'enregistrement a un décalage plausible (moins
  de 10 min, la même règle que les signets automatiques). `clipSec` est la seconde de la vidéo où commencer : le
  moment, moins le décalage, moins 10 s, jamais négatif. Sans enregistrement fiable, les deux valent `null`.
- **Courbe** : un glyphe se pose à `tSec`. Sa hauteur est `goldAt(goldCurve, tSec)`, interpolée entre deux minutes. La
  courbe n'existe qu'aux minutes : il ne faut pas dessiner de détail entre deux points.
- La probabilité de victoire n'est pas exposée (décision 7).
- Le score du bandeau (K/D/A, CS/min, durée) reste celui du match.

### 4. Références de rang : radar et Statistiques (desktop et web)

`currentReference()` renvoie la table de la saison en cours, ou `null`. Elle est lue dans le JSON de l'app, sans
requête. Deux sources :

| `source` | `labelKey` (clé i18n à créer côté Front) | FR / EN | Contenu |
|---|---|---|---|
| `lobbies` (livrée) | `refonte.reference.lobbies` | « joueurs de ton niveau » / « players at your level » | les 1 787 parties classées solo 2026 du cache (≥ 15 min), toutes les lobbies des comptes suivis (Émeraude / Diamant) ; @15 sur 469 timelines |
| `emerald2` (script, pas encore lancée) | `refonte.reference.emerald2` | « Émeraude mid » / « Emerald mid » | ~300 parties de joueurs Émeraude II, prioritaire dès qu'elle existe |

- **Radar** : `buildFundamentalsRadar(recent, snapshot, axes, { table: currentReference(), role })`.
  - Chaque axe que la référence couvre devient le percentile du joueur parmi les parties de son rôle, de 0 à 100, morts
    inversées. Le point porte alors `scale: 'percentile'` et `referenceMedian`.
  - Un axe non couvert garde son échelle fixe, avec `scale: 'fixed'`. C'est le cas de FB, un taux dont seule la moyenne
    a un sens.
  - Sans 4e paramètre, rien ne change.
  - Le percentile d'une moyenne sur 15 parties, lu contre des parties seules, s'écarte plus du milieu que le vrai rang
    du joueur. C'est à écrire dans l'aide (« où se place ta moyenne parmi les parties de joueurs de ton niveau »).
- **Statistiques** : `referenceMedian(table, role, metric)` donne la colonne « référence ». Correspondance :

  | Indicateur | Métrique |
  |---|---|
  | `csPerMin` | `csm` |
  | `kda` | `kda` |
  | `goldDiff15` | `goldDiff15` |
  | `visionPerMin` | `vspm` |
  | `deathsBefore15` | `deathsBefore15` |

  Également disponibles : `goldm`, `dmgm`, `kp`, `deaths`, `cs15`, `xp15`, `gold15`, `csDiff15`, `xpDiff15`, `vsdiff`,
  `pinks`, `wardkill`, `impact` et `cc`. `winrate` et `score` n'ont pas de référence.
- **Rôle** : un `teamPosition` Riot. `SUPPORT`, `MID`, `ADC` et `BOT` sont acceptés. Un rôle inconnu donne `null`,
  jamais une autre ligne.
- **Garder la table à jour** : relancer `npx tsx scripts/build-rank-reference.ts --cache <copie de nexusmind.db>`. Pour
  la table Émeraude II, une fois par patch :
  `$env:RIOT_API_KEY = '<clé>'; npx tsx scripts/build-rank-reference.ts --riot --platform=euw1`. Le script prend environ
  20 min, avec la clé lue dans l'environnement seulement, et l'API Riot est gratuite. Dès que la table existe pour la
  saison, le libellé passe à « Émeraude mid ». Au changement d'année, une table de l'ancienne saison est ignorée : le
  radar revient à l'échelle fixe jusqu'au nouveau calcul.

## Moteur nuit (Moteur, 30/11/2026)

Session Engine, d'après `docs/moteur/engine-reports/2026-11-30-upgrade-nuit.md`. Ce sont des **chiffres pour l'écran
Statistiques**, pas des erreurs : aucun tag. Desktop seulement, lu dans le cache local (les parties importées dans
Ascend), sans aucune requête Riot. Champion, rôle, heure, séries et duo restent dans `stats:night` (Back) : rien n'est
en double.

### API : `engineFiguresGet(query?)` (desktop)

`query` : `{ queue?: 'soloq' | 'flex' | 'both', role?: 'TOP' | … | 'UTILITY' | null, window?: 5..50 }`. Par défaut, les
deux files, tous les rôles et 20 parties.

Renvoie `EngineFigures` (`src/lib/engineFiguresCore.ts`) :
- `games` : les parties comptées, de la saison en cours, les plus récentes d'abord ;
- `withoutTimeline` : les parties de la fenêtre dont la timeline n'est pas en cache. Elles ne sont pas comptées ;
  l'écran peut afficher « 3 parties sans timeline » ;
- `role` : le rôle demandé, sinon le plus joué. C'est la ligne de la référence ;
- `referenceLabelKey` : la clé i18n du libellé de la référence (`refonte.reference.lobbies` = « joueurs de ton
  niveau »), `null` sans référence ;
- `metrics[]` : `{ metric, value, n, referenceMedian, score }`, détaillés ci-dessous ;
- `vision` : `{ objectives, ahead: { n, taken }, behind: { n, taken } }`. Ce sont les objectifs où l'équipe était
  devant ou derrière en vision dans les 90 s, et combien elle en a pris ;
- `recalls` : `{ total, small, earlyPerGame }`. `small` compte les recalls à moins de 500 g dépensés ; `earlyPerGame`,
  les recalls avant 14:00 par partie.

Les champs de `metrics[]` :
- `value` : la moyenne sur les parties qui ont une valeur, avec leur nombre `n` ;
- `referenceMedian` : la médiane de la référence pour ce rôle ;
- `score` : de 0 à 100, la place de la moyenne parmi les parties de la référence. Il vaut `null` pour une mesure
  neutre ou sans référence.

| `metric` | Ce que c'est | Unité |
|---|---|---|
| `goldDiff10`, `xpDiff10`, `csDiff10` | écart avec le vis-à-vis direct à 10:00 | or, XP, CS |
| `xpDiff15`, `csDiff15` | le même à 15:00 | XP, CS |
| `firstRecallSec` | heure du premier recall (hors mort et objets de départ) ; **neutre** : médiane seulement, pas de score | secondes de jeu |
| `firstRecallSpent` | or dépensé au premier recall | or |
| `recallSpent` | médiane de l'or dépensé par recall, dans la partie | or |
| `visionObjWards` | wards posées et détruites par le joueur dans les 90 s avant un objectif, par objectif (hors grubs et garbage time) | wards |
| `visionObjLead` | part des objectifs de la partie où l'équipe était devant en vision | % (0-100) |

**L'or à 15:00 n'est pas ici.** C'est l'indicateur `goldDiff15` de Back (`progressGet`, § 1), pour ne pas afficher deux
fois le même chiffre. Sa médiane « joueurs de ton niveau » s'obtient avec
`referenceMedian(currentReference(), role, 'goldDiff15')`, même définition : le relevé de 15:00, vis-à-vis du même
`teamPosition`.

Phrases possibles :
- « À 10:00, +320 or sur ton vis-à-vis (joueurs de ton niveau : 0) » : `value` et `referenceMedian` ;
- « Devant en vision avant un objectif, ton équipe le prend 68 % du temps ; derrière, 35 % » : `vision.ahead` et
  `vision.behind`.

La vision n'a pas de position de ward (Riot ne la donne pas) : on compte les wards de toute la carte dans la fenêtre.
L'aide doit le dire.

### Règles d'objectif v4 (crossmap)

Le verdict `traded` demande désormais que ce qui est pris de l'autre côté vaille au moins l'objectif cédé
(`crossmap.tradeMinShare` 1). `CrossmapRead` gagne `value` et `objectiveValue`, en or. Les blocs stockés en v3 sont
relus, comme à chaque version. Les tags restent désactivés.

### Addendum du 30/11 : croisement de la recherche Antigravity

Source : `docs/moteur/engine-reports/2026-11-30-croisement-antigravity.md`. Douze mesures de plus arrivent dans
`engineFiguresGet().metrics[]`, sans changer l'API. Ce sont des chiffres, aucun tag.

| `metric` | Ce que c'est | Rôle utile | Référence |
|---|---|---|---|
| `jungleCsAt3` | CS de jungle à 3:00 (24 = six camps) | jungle | médiane 20 |
| `scuttleCrabKills`, `initialCrabCount` | Carapateurs pris (compteurs Riot) | jungle | médiane 4 / 1 |
| `enemyJungleMonsterKills`, `buffsStolen` | camps et buffs pris chez l'adversaire | jungle | médiane 9 / 1 |
| `soloKills` | kills en un contre un | laners | top 2, mid 1 |
| `laneMinionsFirst10Minutes` | sbires de lane avant 10:00 (compteur Riot) | laners | top 71, mid 76, ADC 65 |
| `wardTakedownsBefore20M`, `controlWardsPlaced` | wards détruites avant 20:00, pinks posées | support, jungle | repère seulement : aucun lien avec la victoire mesuré |
| `level6SpikeDeaths` | morts dans les 25 s du niveau 6 adverse, encore niveau 4-5 (4:30-8:00) | laners | moyenne 0,04 par partie ; `score` toujours `null` (mesure rare) |
| `firstClearGankDeaths` | morts sur le jungler adverse entre 2:35 et 3:30 | laners | moyenne 0,04 par partie ; `score` toujours `null` |
| `baronPowerPlay` | écart d'or gagné par l'équipe dans les 3 min après son Baron, en moyenne par Baron de la partie | tous | médiane +2 492 g |

- Les compteurs `challenges` viennent du match, pas de la timeline. Une partie dont la clé manque compte `null`.
- L'aide doit le dire : les chiffres d'invasion (Carapateurs, camps adverses) suivent aussi l'avance de l'équipe ; ce
  ne sont pas des causes de victoire.
- `baronPowerPlay` est un chiffre d'équipe. Le même nombre vaut pour les 5 joueurs.

## Moteur 02/12 : wards, crossmap, duo, drivers, référence par joueur

Rapport : `docs/moteur/RAPPORT_02-12_wards_crossmap.md`. Ce sont des chiffres seulement, aucun tag.

### Wards (fiche de session et de partie)

`PlayerGameStats.wards` (par partie) et `wards` de la session (somme). Le type est `WardFigures`
(`src/lib/microReview/wardReads.ts`), et vaut `null` pour un résumé plus ancien :

| Champ | Sens |
|---|---|
| `wards`, `precise` | wards posées ; celles lisibles à l'emplacement près (rayon de confiance ≤ 1 470, mis à jour le 02/12) |
| `byPrecision.spot / zone / uncertain` | 02/12 : wards lisibles à l'emplacement (≤ 1 470), à la zone (≤ 3 700), ou incertaines. Une ward incertaine n'a ni zone, ni côté, ni setup, ni « mauvaise ward » |
| `byZone.dragon / baron / other / uncertain` | sur un emplacement de ward de la carte de l'utilisateur côté Dragon, côté Baron / Herald / Grubs, ailleurs, ou incertaine (02/12). Pas d'Atakhan en 2026 |
| `bySpot.pit / entrance` | sur un emplacement « fosse et bushes » ou « entrée de jungle » |
| `stance.offensive / defensive / neutral / uncertain` | moitié adverse ou sa moitié ; dans la rivière, selon l'or d'équipe (devant à ≥ 1 000 g, ou ≥ 500 g avec ≥ 3 kills d'avance) |
| `deep.offensive / defensive` | dans la jungle adverse ou dans la sienne |
| `setup`, `setupObjectives { n, taken }` | wards posées dans la minute avant un objectif joué, dans son périmètre ; objectifs préparés, et combien ont été pris (cache : 57,5 % avec, contre 38,5 % sans) |
| `bad`, `badExamples[] { tSec, play, playAtSec }` | ward sur l'autre moitié du play suivant (objectif, tour, fight), alors que le poseur n'y est pas resté. **Repère seulement** : aucun signal sur le cache |

Une ligne d'aide : « Riot ne donne pas la position des wards : on prend celle du joueur qui la pose. »

### Crossmap et duo (`RuleCounts`)

- `crossmap.justifiedBy` : `{ outnumbered, 'jungle-out', 'jungle-away', garbage }`.
- `crossmap.examples[]` : `{ gameId, atSec, kind, verdict, reason, value, objectiveValue }`, jusqu'à 2 par verdict.
- `duoApplies` : afficher la section Duo seulement s'il vaut `true` (ADC, support ou chiffre d'équipe).
- 02/12, précision des positions (`docs/moteur/RAPPORT_02-12_precision_positions.md`) :
  - `positions { reads, spot, zone }` : lectures de position derrière la prio, la contestation et la crossmap, et combien
    sont précises à l'emplacement (≤ 1 470) ou à la zone (≤ 3 700). Texte : « {spot} positions sur {reads} précises » ;
  - `crossmap.uncertain` : objectifs cédés que les positions ne tranchent pas ;
  - `crossmap.probable` : parmi les verdicts, ceux lus sur des positions probables. À afficher « dont {probable}
    probables » ; un verdict probable n'est jamais présenté comme sûr ;
  - par objectif (`ObjectiveRuleEntry`) : `contested` peut valoir `null` (les positions ne tranchent pas),
    `contestedProbable` donne alors la meilleure estimation, et `crossmap.sure` vaut `false` pour un verdict probable.

### Drapeau de confiance « précis / estimé / incertain » (02/12)

Type `ConfidenceFlag = 'precise' | 'estimated' | 'uncertain'` (`src/lib/microReview/positionTrack.ts`), libellés
« précis », « estimé », « incertain ». Rapport : `docs/moteur/RAPPORT_02-12_precision_positions.md` § 7.

| Où | Champ |
|---|---|
| Ward | `WardRead.precision` (spot / zone / uncertain) → `confidenceOfPrecision()` ; `stance: 'uncertain'` aussi quand l'état d'équipe est dans la marge |
| Roam, gank | `RoamEntry.confidence`, `GankEntry.confidence` |
| Morts autour des win conditions | `WinconDeath.kind: 'uncertain'` (aucun tag) ; `RuleCounts.wincon.deaths.uncertain` |
| Référence (percentiles) | `referenceConfidenceOf(table, role, metric)` → `{ flag, n, errorPts }` ; moyenne du joueur : `sampleConfidence(games)` (`src/lib/rankReferenceCore.ts`) |

Une lecture incertaine s'affiche comme telle, sans classement : « incertain : trop loin de tout repère de la partie ».

### Lecture de la minimap des enregistrements (02/12)

Rapport : `RAPPORT_02-12_precision_positions.md` § 8. Les chiffres existants deviennent plus précis d'eux-mêmes (aucun
champ à changer). À ajouter côté Front :

| Appel | Usage |
|---|---|
| `window.api.minimapStatus()` → `MinimapReaderStatus` (`src/lib/ipc.ts`) | « 12 parties lues, 1 en cours » ; les échecs par raison |
| `window.api.minimapBackfill()` | Bouton « Lire la minimap de mes anciens enregistrements » quand `backfillable > 0`. Texte : « Lu sur ton PC, en arrière-plan, jamais pendant une partie. La vidéo ne quitte pas ton PC. » |

Raisons d'échec (`failures`) : `no-minimap` (minimap cachée ou déplacée), `no-match` (icônes non reconnues), `not-aligned`, `no-video`, `no-icons`, `ffmpeg-error`.

Définitions en une ligne pour l'aide :

| Verdict ou raison | Texte |
|---|---|
| Échangé | ce qu'on a pris de l'autre côté vaut au moins l'objectif cédé |
| Sans échange | rien d'équivalent pris ailleurs |
| Justifié, `outnumbered` | nous étions moins nombreux |
| Justifié, `jungle-out` | notre jungler était mort |
| Justifié, `jungle-away` | notre jungler était de l'autre côté de la carte |
| Justifié, `garbage` | partie jouée d'avance |

Exemple de timer : « 12:40, Dragon cédé : justifié, notre jungler était mort ».

### Drivers de l'assistant

`WinDriver.split = { threshold, kind: 'zero' | 'median', above { n, winRate }, below { n, winRate }, favourable, deltaPts }`
et `confounded?`. Les libellés sont déjà branchés dans `AssistantCard` (`assistant.drivers.favourable`, `above`,
`below`). « Plus grandes évolutions » : 3 éléments.

### Référence par joueur

- `window.api.rankReferenceGet()` (desktop) renvoie `{ table, source: 'local' | 'frozen', localGames, minGames: 100, building }`.
- Dans les écrans, remplacer `currentReference()` par `await loadRankReference()` (`src/lib/rankReference.ts`).
  C'est le cas aujourd'hui de `DashboardPage`, `StatsInsightsTab` et `CollectiveStatsTab`. La fonction renvoie la table
  du joueur dès qu'il a 100 parties classées solo de la saison en cache, sinon la table figée.
- Libellés `table.labelKey` :

  | Clé | Texte |
  |---|---|
  | `refonte.reference.local` | « joueurs de ton niveau » |
  | `refonte.reference.frozen` | « échantillon Ascend (Émeraude-Diamant) » |
  | `refonte.reference.emerald2` | « Émeraude mid » |

  Les clés sont ajoutées en FR et en EN.
