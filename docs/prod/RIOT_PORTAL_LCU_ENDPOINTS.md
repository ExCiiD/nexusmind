# Déclaration Riot Developer Portal — League Client API et Live Client Data API

_10/12/2026 · Cyber MB3 (revue « Fiches matchup »). Texte à coller par l'utilisateur dans le Developer Portal, sur l'application Ascend
déjà enregistrée, dans la note / description du produit (Riot : « We need to know which endpoints you're using and how you're
using them », developer.riotgames.com/league-client-apis.html ; « Before you release an application (or an update) that uses
the League Client API… you must contact us and let us know », riotgames.com/en/DevRel/changes-to-the-lcu-api-policy)._

**Où coller :** developer.riotgames.com › Apps › Ascend › modifier la description (ou « Add a note »). Le texte est en anglais
(langue du portail). Coller le bloc A ; le bloc B déclare les accès LCU que l'app utilise déjà, à coller aussi si le portail
ne les a jamais reçus (rien ne l'indique dans `docs/prod/`).

**À faire avant la release qui contient les Fiches matchup.** Rien d'autre ne change côté Riot : pas de nouvelle clé, pas de
nouvelle requête vers les serveurs de Riot (tout est local, 127.0.0.1).

---

## Bloc A — à coller (nouveautés « Fiches matchup »)

```
League Client API (LCU) and Live Client Data API use — Ascend "Matchup sheets" (desktop app, Windows)

Ascend is a self-coaching app. "Matchup sheets" lets a player write their OWN notes for each lane matchup (runes they
built themselves, build, trades, power spikes, what to abuse / never do). All calls below are local (127.0.0.1), made by
the desktop app only, with the lockfile credentials, never sent anywhere. No data from these calls leaves the PC.

1. lol-champ-select — GET /lol-champ-select/v1/session
   Purpose: read the local player's locked champion, assigned position, and the enemy champions already shown in champ
   select, to open the player's own sheet for that matchup.
   Frequency: every 3 s, only while /lol-gameflow/v1/gameflow-phase is "ChampSelect" (phase read every 5 s), unless the
   player turned the matchup-sheet window off (default: the app asks once whether to open it). No writes. Nothing hidden by the game is read or inferred (no enemy positions, no names, no MMR).

2. lol-perks — GET /lol-perks/v1/pages, GET /lol-perks/v1/inventory, POST /lol-perks/v1/pages,
   DELETE /lol-perks/v1/pages/{id}
   Purpose: import a rune page the PLAYER built and saved in Ascend into their client.
   - Default: only when the player clicks "Import into client".
   - Optional setting, OFF by default: when the player's pick is locked in champ select, import the page the player
     saved for that champion and lane (or for that matchup). Ascend never chooses runes for the player: no statistics,
     no recommendations; if the player saved nothing, nothing happens.
   - Ascend only ever deletes/replaces the single page it created itself (we keep its id and check it still carries the
     "Ascend · " name). The player's own pages are never modified; if no slot is free, the import is refused.
   - At most one import at a time, 3 s apart.

3. Live Client Data API — GET https://127.0.0.1:2999/liveclientdata/allgamedata (and /gamestats, already used for
   game detection)
   Purpose: during the player's own game, read the champions and positions already visible in game to keep showing the
   player's own matchup sheet in a separate window they can put on a second screen.
   Frequency: every 15 s while a game is in progress, only if the player enabled the window.
   It is a normal desktop window, never an overlay, never drawn over the game, not always-on-top. It shows only the
   player's own notes; it gives no live information, timers, cooldown tracking, enemy stats or advice computed from the
   game. If the lane opponent is uncertain, the player picks it.

Settings: the second-screen window asks once (default) / always / never; the automatic rune import is off by default.
Both can be turned off at any time in the app.
```

## Bloc B — accès LCU déjà présents dans l'app (à déclarer s'ils ne l'ont pas été)

```
Other League Client API calls already used by Ascend (all local, GET unless noted):
- /lol-gameflow/v1/gameflow-phase — never restart for an update during a game; detect champ select / game start.
- /lol-match-history/v1/products/lol/current-summoner/matches, /lol-match-history/v1/games/{gameId},
  /lol-match-history/v1/game-timelines/{gameId} — the player's own recent games for their post-game review.
- /lol-summoner/v1/current-summoner, /lol-ranked/v1/ranked-stats/{puuid} — the logged-in player's own season peak, shown
  only to them (the puuid stays in the app's main process).
- /lol-platform-config/v1/namespaces/LoginDataPacket/platformId — the player's platform, to open replays of their region.
- /lol-replays/v1/configuration, /lol-replays/v1/metadata/{gameId}, POST /lol-replays/v1/rofls/{gameId}/watch — open the
  player's own downloaded replay on their click (one POST at a time, 10 s apart).
```

## Bloc C — à coller (nouveauté « Replays d'équipe », 10/12/2026)

```
League Client API (LCU) use — Ascend "Team replays" (desktop app, Windows)

After a team practice game (scrim or custom), the app of the session's designated responsible (usually a player of
that game) asks its own League client to download the game's replay, so the team's coach can review it later.

1. lol-replays — GET /lol-replays/v1/metadata/{gameId}, POST /lol-replays/v1/rofls/{gameId}/download
   Purpose: the same as the client's own "Download" button in match history, for the games of the team's own sessions.
   Frequency: a few minutes after each game of a team session, then at most every 15 minutes for 3 days, 3 tries per
   game at most. Ascend stays at 8 downloads per hour and 40 per day per PC, under Riot's limit of 10 per hour.
   Fixed paths, numeric game id only, one POST at a time, 10 s apart. Off by default: the responsible turns it on.
2. The replay file is shared, unmodified, only with the staff of that team (private storage, deleted at the next
   patch or after 30 days at most by a daily server job). Ascend never modifies the file. Nothing is sent to Riot's
   servers by Ascend itself.
3. The coach opens the replay with the existing POST /lol-replays/v1/rofls/{gameId}/watch (block B).
```

---

## Pour mémoire (références dans le code)

| Accès | Fichier | Garde-fous |
|---|---|---|
| Champ select | `electron/main/lcuClient.ts` `lcuChampSelect` ; `electron/main/matchupLive.ts`, `electron/main/matchupRunes.ts` | lecture seule, chemin fixe, seulement en phase ChampSelect, sauf si la fenêtre est réglée sur « Jamais » (défaut : demander une fois) |
| Pages de runes | `electron/main/lcuClient.ts` `lcuImportRunePage` ; `electron/main/lcuRunesCore.ts` `importPlan` ; `electron/main/runePageSlot.ts` | page validée contre l'arbre Data Dragon, une seule page remplaçable (id gardé + nom « Ascend · »), limiteur 3 s |
| Replays d'équipe (10/12) | `electron/main/lcuClient.ts` `lcuDownloadReplay`, `lcuReplayMetadata` ; `electron/main/teamRofl.ts` ; `electron/main/teamRoflCore.ts` | POST à chemin fixe, gameId numérique, même limiteur que la lecture (10 s) ; 8/h et 40/j ; réglage « Auto » dans la fiche ; fichier envoyé tel quel, désactivé par défaut |
| Live Client | `electron/main/matchupLive.ts` (via `gameDetector.liveClientGet`) | toutes les 15 s en partie, seulement si la fenêtre est activée ; fenêtre normale, preload à 3 appels |
