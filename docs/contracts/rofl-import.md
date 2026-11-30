# Contract: importing a game from its replay (.rofl) or a ReplayBook CSV (30/11/2026)

Owner: Back. Decision: DECISIONS 30/11. Report: docs/notes/rofl-timeline-feasibility-30-11.md. Security review:
Cyber, docs/AUDIT_SECURITE.md (R1-R4, CSV1-CSV3).

## What it does
- For a game Riot did not return (still `live_…` 6 min after its end, src/lib/roflImportView.ts), the review page
  offers « Importer le replay (.rofl) » and, in the « ? », « Importer un CSV ReplayBook ».
- IPC: `replay:import-rofl` / `replay:import-replaybook-csv` (gameId, queue ∈ soloq|flex|normal|aram|custom). The file
  is picked in the MAIN process's dialog, pre-filled with the client's replay folder: the renderer never sends a path.
- Both give the same data (the replay's end-of-game scoreboard, roflCore.playerFromStatsRow) and the same mapping:
  a match-v5 shaped body flagged `metadata.source = 'rofl'`, saved with overwrite:false, the player stamped with the
  account's app puuid, the Game row updated. No timeline: timeline-based engine features do not run on it.
- Riot's own body replaces it as soon as Riot has the match (ensureMatchCache), and the Game row is resynced (R4).
- Refused with a clear message: renamed file (the id is in the file NAME), another game's replay, an id already in the
  history, player not in it, unreadable / non-current-season file, too large.

## Rules for untrusted input
- Bounded reads only: lstat regular file, extension, size limit, open + fstat == lstat, bounded reads (R/CSV1).
  .rofl ≤ 300 MB (only head, last 4 bytes and the ≤ 4 MB metadata block are read); CSV ≤ 2 MB and ≤ 2 000 rows.
- JSON / CSV parsing only, nothing evaluated; whitelisted fields; counters are whole numbers 0..10 000 000 (R1);
  champion = ^[A-Za-z0-9]{1,30}$ (R2, it reaches a Data Dragon URL); names without control, zero-width or bidi
  characters (R3); team ∈ {100, 200}; ≤ 16 players; match id from the file name with a platform whitelist.

## CSV3: if Ascend ever EXPORTS a CSV
Names imported from a replay or a CSV may start with = + - @ (inert inside the app). Any future CSV export (stats,
history, scouting…) must neutralise formula injection: prefix a cell starting with = + - @, a tab or a carriage return
with a single quote ('), and quote every cell. Today Ascend exports no CSV.
