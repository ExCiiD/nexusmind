# Bug: team session auto-started but got no game; a solo session took the customs (01/12/2026, Back)

User: « une session d'equipe a eté crée et s'est lancé automatiquement à l'heure prévue par contre aucune game n'a
eté enregistrée et une session solo s'est lancée en meme temps et les games sont partie dedans. mais vus que c'etait
des custom il n'y a pas les stats et uniquement kda gold etc ».

## 1. Evidence (read only: the user's local DB and logs, prod Supabase via one SELECT)
| Time (UTC, 30/11) | What |
|---|---|
| 19:00 | Team session `138f70bb…` (group d6d2a5ed…, calendar event ece59890…) auto-starts, `queue_filter = scrim`. |
| 19:15 | Game 1 starts. Ascend's start-of-game hook creates a SOLO session `cmx3nf2p…` (`autoStarted = 1`). |
| 19:51 / 20:44 | Games 1 and 2 end (Olaf 8/4/3, Ambessa 5/2/11) → into the solo session. |
| 21:00 | The team session ends automatically (event end): 0 games in `team_session_games`. |
| 21:01–21:27 | Game 3 (K'Sante 5/2/6), after the team session had ended → solo session too. |
All three Game rows are still provisional: `matchId = live_…`, `queueType = pending`, stats = the live-client snapshot
(KDA, CS, vision; no gold, damage, items, timeline). Their game logs name the real matches: `EUW1_8061794095`,
`EUW1_8061870769`, `EUW1_8061943314` (`-GameID` + `-PlatformID=EUW1`); no MatchCache row for them (Riot never
returned them), no queue or game type in the game log.

## 2. Root causes
**A. The local session logic does not know team sessions exist.**
- `startAutoSession()` (electron/main/ipc/session.ipc.ts:93), called at every game start (index.ts onGameStart), only
  checks for an active LOCAL session, so it created a solo session although a team session was live.
- `sessionForNewGame()` (electron/main/offSessionGames.ts:41) puts the game in the active local session, i.e. that solo
  session. Team sessions live only in Supabase (`team_sessions`); the desktop knows them through
  `getLiveSessionsCached()` (sync/syncService.ts:118), which neither function reads.

**B. A game reaches a team session only after Riot's match-v5 returns it.** `reportGameToLiveTeamSessions`
(index.ts) runs from `afterGameEnriched`, i.e. only once the post-game lookup (gameDetector.enrichWithMatchApi) found
the match. Riot's match-v5 does not serve custom games (except tournament-code games): the three lookups and the
stranded-game retries (every 20 min) never found them, so nothing was ever reported. The real match ids were known
from the game log the whole time (`gameRef`), unused for this.

**C. (data) Custom games keep only the live-client snapshot**: everything else comes from match-v5 (body + timeline),
which customs never get. The team session page fetches each game from Riot too ("partie non trouvée chez Riot").

**D. Side finding (recorder, mine):** at the end of games 2 and 3 the closing game window made the encoder fail; the
segment resume then fell back to the WHOLE SCREEN ("Screen 1") for ~2 s before the end-of-game stop (recording.log
20:44:45). A resume must only re-attach the game window.

## 3. What the design intends (DECISIONS)
- 20/11: team sessions are created from Planning events and open/close at the event's time; « seules les parties
  d'une session d'équipe (flex, scrim, ranked5), les customs et les tournois sont un contexte d'équipe ».
- 27/11: a solo session starts automatically at a game start, chained games share it.
=> During a live team session the games are team context: no automatic solo session, the games reported to the team
session, and (locally) kept out of the solo KPIs.

## 4. Fix (done, uncommitted)
1. `startAutoSession` does not start a solo session while a team session is live for the user (cached live list, no
   extra request; signed out = none).
2. `sessionForNewGame`: a live team session wins over an AUTOMATIC solo session: the game goes to the off-session
   container (history and stats as usual, out of the solo KPIs). A solo session the player started himself is kept.
3. Customs reach the team session without Riot: when the post-game lookup has a game-log match id but Riot still has
   no match after ~30 s (5 tries), the id is reported at once to the live sessions whose filter takes customs
   (`scrim`, `all`); the DB's unique(session, match) dedupes teammates. Normal / flex games keep the existing path
   (reported once Riot returns them, with their queue checked).
4. When the lookup gives up on a game the game log identified, the game's queue becomes `custom` (instead of
   `pending` forever): Riot only misses customs; if Riot finds it later, the stranded recovery rewrites it.
5. Recorder (D): a resume only re-attaches the game window, never the screen.
Tests: tests/unit/teamSessionRouting.test.ts.

## 5. Repair of the 30/11 games (proposed, NOT run)
- Local (the user's PC): move games 1-2 (and 3 if the user wants it there) from the automatic solo session
  `cmx3nf2p…` to the off-session container, then delete that session if it ends empty. Script:
  `scripts/repair-team-customs-30-11.mjs` (dry run by default, `--apply` writes; backs the DB up first).
- Prod (needs the user's go): `insert into team_session_games (session_id, match_id) values
  ('138f70bb-65c5-42ed-8a3e-9aec8c594eec','EUW1_8061794095'), ('138f70bb-…','EUW1_8061870769')` — game 3 started
  after the session ended (21:01 > 21:00): include it only if the user says it was part of the scrim.
  The games would show in the team session, without stats (C).

## 6. Stats for custom games (C): options
| Source | What it gives | Cost / risk |
|---|---|---|
| Live Client Data (already polled every 5 s in game) | per player: KDA, CS, ward score, level, items; events with times (kills, objectives) | none new; no gold, no damage, no positions |
| .rofl import (option C, in the app) | the 10 players' full scoreboard (~240 counters: gold, damage, vision, wards, objectives…) | the player must download the replay from the client's match history (customs are listed there); manual |
| LCU end-of-game stats block (`/lol-end-of-game/v1/eog-stats-block`, read once after the game) | the same full scoreboard as the .rofl, for the 10 players, automatic, seconds after the game | reads the League client's local API: "not officially supported" by Riot; the site's audit said "no LCU" (still read-only, nothing injected or written) |
| Riot match-v5 | everything incl. timeline | never for customs, except tournament-code games |
**Recommendation:** (1) the LCU end-of-game block, read-only, at game end for any game Riot will not serve (customs):
full scoreboard automatically, mapped with the .rofl mapper (same keys) and flagged « partiel » like a replay; also
uploaded as the team game's match data so the team session page shows the scoreboard. Needs a decision (it changes
the "no LCU" line of the site audit, not the « n'injecte rien / n'écrit rien » sentence). (2) Meanwhile the existing
.rofl import fills a custom game fully when the player downloads its replay. No timeline in any case.

## 7. Update after the user's decision « Oui, lecture LCU » (01/12)
Better than the end-of-game block: the League client keeps customs in its own match history, read-only:
`/lol-match-history/v1/games/{id}` (10 players × ~118 stats, Riot IDs, teams, objectives) and
`/lol-match-history/v1/game-timelines/{id}` (a frame a minute: gold, XP, level, CS, POSITION per player; events
CHAMPION_KILL / ELITE_MONSTER_KILL / BUILDING_KILL with positions). Checked on the 3 customs of 30/11. It also works
after the fact (the client keeps its history), so stuck games are recovered, not only new ones.
- electron/main/lcuCore.ts (pure): lockfile, client game → match-v5 (stats renamed, champion names from Data Dragon,
  roles cleaned up per team, queue 0 = custom like match-v5, teams/objectives) and timeline → match-v5 frames/events,
  flagged `dataVersion: 'lcu'`; untrusted-input rules as for the .rofl import. The client gives Riot's raw puuids:
  players known by Riot ID (own accounts, rosters) get the app's puuid.
- electron/main/lcuClient.ts: GET only, 127.0.0.1 only, 3 whitelisted paths, 5 s timeout, 8 MB cap.
- electron/main/lcuImport.ts: ~30 s after a custom (3 tries) and, for the stuck games of the last 14 days, at start-up
  and every 20 min: the match + timeline are cached, the game row updated (real id, queue custom), then the usual
  post-game work (events, detected mistakes, tiers, micro-review) and the team game's `match_json` upload.
- History lists custom games (they are never in Riot's list).
- Verified on a fresh copy of the user's real DB, built app, the real client read-only: the 3 stuck customs recovered
  with their timelines (37 / 39 / 25 frames), 71 / 81 / 59 events, 6 / 7 / 1 detected mistakes, shown in History as
  custom. Not in the client's data vs Riot: item / ward / level-up events, challenges.
- Site: the FAQ sentence now names the client's data (FR/EN), the privacy page has a row for it (site/src only).
