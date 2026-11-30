# Electron smoke test of the v2 working folder (30/11/2026, Back)

The REAL app (`npm run build` → `out/`, uncommitted working folder, beta.29 + v2), driven by Playwright `_electron`,
with an isolated userData holding a COPY of the user's real data (online SQLite backup of `%APPDATA%/nexusmind/data/
nexusmind.db` + `cloud-state.json`). The real folder was only read. Local mode (`NEXUSMIND_CLOUD_DISABLED=1`), no
sign-in: the keychain (session token) was not copied. FR UI. Files: `smoke-report.txt` (per route: time, main text,
probes, console errors, failed requests), `main-process.log`, one screenshot per route.

## 1. Migrations on real data
- Current real DB: 53/53 migrations already applied (review_progress included), nothing pending.
- Proof of `20261129120000_review_progress` on real data: the app started on a copy of the user's automatic backup
  `nexusmind-2026-11-29T11-10-58-210Z-before-20261129120000_review_progress.db`. It made its safety backup first, then
  applied the migration: `watchedSec REAL DEFAULT 0` and `reviewActionAt DATETIME` present, the launch backfill
  stamped 6 of 32 games, `PRAGMA integrity_check` = ok.

## 2. Start-up
- Cold (first launch, with the migration): window 1.5 s, dashboard settled 2.0 s.
- Warm: window 0.5-0.6 s, dashboard settled 1.0-1.2 s.
- Main process: no crash, no unhandled exception. Only `Error occurred in handler` lines from IPC handlers that need
  the cloud session, called at start-up although the app runs without one (noise, listed in § 5).

## 3. Routes (23): 0 renderer console errors, 0 page errors, 0 error boundaries
Dashboard, Profil, Mon plan, Session, Record Hub, record player, Revue (full mp4 + old raw webm), Historique,
fiche de session, Statistiques (+ Progression), match detail, Laning phase, Labo d'erreurs, Réévaluation, Stats
collectives, Lobby, Management, Coaching, Sessions d'équipe, Paramètres, Aide. Each route settles in ~1.5 s
(fixed wait), player routes ~2.3 s.

## 4. Real data shown (not placeholders)
- Dashboard: "Bon retour, ExCiiD", streak 2 days, JUNGLE, "18 parties".
- Profil: card ExCiiD 3XC#AIGRI, 36 games, 3 reviews, 165 days.
- Record Hub: 14 recordings, grouped by day (25/11: Wukong vs Cho'Gath L 1/1/0, Jayce vs Locke W 6/7/3…).
- Player on a real recording (25/11 Jayce vs Locke, 27:37 game, 28:41 video): loaded (readyState 4, no error), the
  event markers on the timeline, chips Kill 6 · Mort 7 · Assist 3 · Nashor 1 · Tour 3 · Plaque 12 · Auto 7,
  7 detected mistakes listed (Bad trade 3:12…) — `07b-review-player-markers.png`.
- Revue: match header, "Erreurs détectées · 7", gold curve and the moments to qualify.
- Session sheet: TOP 3XC#AIGRI, 4 games 2W-2L, KDA 1.63. Match detail: laning @15 (5 344 gold…). Laning phase:
  note C 24/100, CS@14 -37. Labo: "Fatales (20)" tile, families, filters. Progression: last assessment 20/11, 8.4/10.

## 5. Not covered / findings
- Cloud features need a session (not signed in, by rule): Stats collectives, Lobby, Management (tryouts included),
  Coaching show "Connecte-toi…"; Sessions d'équipe shows "Pas encore de groupe".
- Historique shows "Aucune partie récente" without a session: `stats:match-history` (electron/main/ipc/stats.ipc.ts:607)
  lists Riot match ids through the proxy, which needs the Ascend sign-in, while 36 games are in the local DB. The
  empty state is misleading offline (should say "sign in" or fall back to the local games).
- Old raw `.webm` (25/11, never remuxed): the player shows "0:00 / Infinity:NaN" and every marker at 0:00:
  `formatMs` (src/lib/mediaCore.ts:13) does not guard a non-finite duration, shown at PlayerBarV2.tsx:317.
- Start-up IPC noise without a session (main stderr): `riot:lookup-account` (LOGIN_REQUIRED), `my-team:session-objectives`,
  `my-team:vod-action-items` (LOGIN_REQUIRED), `microreview-cloud:my-verdicts`, `wellbeing:consent-get`,
  `access:is-admin` (CLOUD_NOT_CONFIGURED): the renderer calls them without checking the session.
- Not exercised: a live game / the recorder (no game), YouTube, sync.

## 6. After the fixes (30/11, same isolated copy, rebuilt)
- Historique offline: `stats:match-history` merges the local games (same queues as the Riot list) and shows a game
  from its own row when its match body is neither cached nor reachable (electron/main/matchHistoryCore.ts):
  "11 parties · 5 V, 6 D" instead of "Aucune partie récente".
- Raw webm: the player reads the real length (seek far past the end, `durationchange`, back: `resolveUnknownDuration`
  in src/lib/mediaCore.ts), `formatMs` prints "--:--" for an unknown length, and an unknown length never reaches the
  markers: "0:00 / 10:35" (635 s) instead of "0:00 / Infinity:NaN".
- Signed out: the six cloud reads answer quietly (empty list, consent "none", not admin; the sidebar's own rank =
  null) through electron/main/ipc/quietSignedOut.ts; `riot:lookup-account` still errors for any other Riot ID (the
  onboarding preview). Main stderr: 0 "Error occurred in handler" (was 6); left: `[getSeasonMatchIds] … failed` warnings.
- Still 0 renderer console errors, 0 page errors on the 23 routes. Screenshots and report: `after-fixes/`.

## How to run it safely (read before any smoke test on real data)
- Set BOTH variables: `NEXUSMIND_USER_DATA=<scratch folder>` AND `NEXUSMIND_DB_PATH=<scratch folder>/data/nexusmind.db`.
  An unpacked build (`npm run build` + `electron .`) ignores the userData folder for the database: without
  NEXUSMIND_DB_PATH it opens `<repo>/dev.db` (electron/main/database.ts resolveDbPath), not the copy.
- Unset `ELECTRON_RUN_AS_NODE` (set by the Claude desktop app): even an empty value makes Electron run as plain Node.
- `NEXUSMIND_CLOUD_DISABLED=1` for a local run; never copy the keychain (it holds the session token).
- Copy the real DB with SQLite's online backup (`node:sqlite` `backup()`), never a file copy: the installed app may be
  writing it. The real folder is only read.

## 7. Final review F-1 (30/11): « duplicate column name: weight »
- Cause: two callers extended the local MistakeTierCache table at once (both read PRAGMA table_info before either ran
  the ALTER). Fix: electron/main/tierCacheSchema.ts, one shared run per client, run once at start-up right after the
  migrations (database.ts initDatabase), columns added only when missing, a « duplicate column name » counted as done,
  a failed run retried. Tests: tests/unit/tierCacheSchema.test.ts (real SQLite file; the old code reproduces the error).
- Re-run on a fresh copy of the user's real DB, which was exactly in the F-1 state (MistakeTierCache with 262 rows and
  neither `weight` nor `gold`), both variables set: columns added, 262 rows kept, 0 « duplicate column », 0 IPC handler
  error, 0 renderer console/page error on the 23 routes, Labo « Fatales (20) », start-up 1.1 s window / 2.0 s settled.
