# .rofl → timeline: what is feasible (Back, 30/11/2026)

User's ask (via Chief): « je veux que l'app convertisse ce fichier en CSV pour en extraire les données », i.e. do in-app
what ReplayBook does, ideally get the timeline-level data the engine needs. Sources read (public only, no binary
downloaded): ReplayBook README + docs/getting-started/exporting-player-data.md, roflxd README (ReplayBook's parser),
Riot's developer docs https://developer.riotgames.com/docs/lol (Game Client API: Live Client Data + Replay API) and its
samples liveclientdata_events.json / liveclientdata_sample.json.

## 1. What ReplayBook's CSV is
- ReplayBook does NOT play the replay: its export reads the replay FILE. roflxd (its reader): "does not parse payload
  data. However it parses all player data"; the payload is "a dump of the game's packet data" and "obfuscated".
- The export is PER PLAYER, end of game: the replay's own attribute names (CHAMPIONS_KILLED, GOLD_EARNED, ITEM0-6,
  PERK*, WIN, TEAM, RIOT_ID_GAME_NAME, PUUID, SKIN, LEVEL, EXP, Missions_*…, ~290). No per-timestamp row, no position,
  no event. `PLAYER_POSITION` / `TEAM_POSITION` are lane labels.
- => Ascend's in-app .rofl import (30/11, roflCore.ts) already reads exactly this data (the same metadata block), in
  one click, with no external tool. "Converting to CSV" would add nothing the app does not already extract.

## 2. Getting a timeline by playing the replay (Replay API + Live Client Data during playback)
What Riot documents:
- Replay API: "By default the Replay API is disabled". Enabling it = writing `EnableReplayApi=1` under `[General]` in
  the player's `League of Legends/Config/game.cfg`. Endpoints: /replay/game, /replay/playback (pause, time to seek),
  /replay/render, /replay/recording, /replay/sequence. No playback-speed field nor maximum is documented.
- Launching a replay for playback: not documented (the League client's API, LCU, is "not officially supported for
  third party applications").
- Live Client Data: described for "an active game"; availability during replay playback is not stated.
  Per player (playerlist / playerscores / playeritems): level, items, kills, deaths, assists, creepScore, wardScore,
  isDead, respawnTimer, lane label. Events (eventdata): GameStart, MinionsSpawning, FirstBrick, TurretKilled,
  InhibKilled, DragonKill (type, stolen), HeraldKill, BaronKill, ChampionKill (killer, victim, assisters), Multikill,
  Ace, each with EventTime. NOT documented anywhere: per-player gold, per-player XP, x/y positions (only the local
  player's currentGold, which does not exist in a replay).

So, even if playback works:
| Engine need | From playback sampling |
|---|---|
| Gold curve per player / team (tiers: fatal/critical by gold swing, win condition = most fed) | NO |
| XP per player | NO (only level) |
| Positions (deaths location, roams, prio/crossmap, warding zones, "seul côté objectif") | NO |
| Kill / objective events with time (deaths, dragons, Herald, Baron, turrets, inhibs) | yes (if the API answers during replays: unconfirmed) |
| Items, level, K/D/A, CS, ward score over time | yes (sampled) |
=> A partial timeline: the event-based detectors could run (deaths timing, objectives taken/lost, item spikes), the
gold/position-based ones (tiers, micro-review moments, lane phase, objective rules, win condition) could not.

Costs and risks of the playback converter:
1. Writing `game.cfg` = changing a game setting: the site sentence « n'écrit rien dans les fichiers ni les réglages du
   jeu » would become false, and it needs the player's explicit consent (or the player sets it themselves).
2. Launch method undocumented (LCU or the game executable with arguments): fragile across patches.
3. A replay only plays on its own patch: the user's 7 replays (16.12–16.15) cannot be played on today's client
   (16.23). Only fresh replays (same patch) qualify, which is exactly the "Riot did not return the game" case, so OK.
4. The game client runs fullscreen during conversion (minutes of the player's PC), speed control undocumented.
5. Riot policy: Live Client / Replay API use by third-party apps is not explicitly addressed; the general Game
   Integrity rules apply (post-game analysis is fine).

## 3. Better source for the same data: capture it during the real game
Ascend already polls 127.0.0.1:2999 every 5 s during every game (game detection + live snapshot), with no game.cfg
change. Recording `eventdata` + `playerlist` (items, level, scores) during the game gives the SAME partial timeline as
replay playback, for every game, with no replay, no client relaunch, no setting written, and it covers the "Riot did
not return the game" case going forward. Still no gold/XP/positions (only Riot's match-v5 timeline has them).

## 4. Recommendation / decision needed
- Done now: the ReplayBook CSV import (same mapping as the .rofl import), the « ? » kept as manual route.
- Decision for the user (Chief): (A) live capture during the game (recommended: no setting written, every game,
  ~same data as playback); (B) replay-playback converter (needs game.cfg write with consent, undocumented launch,
  same partial data); (C) neither. In all cases the gold/position-based engine needs Riot's timeline.
