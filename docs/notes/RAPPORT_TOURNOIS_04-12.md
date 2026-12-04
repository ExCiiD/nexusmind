# Lot 26 · Tournaments and trophy room — Back report (04/12/2026)

Request: `docs/notes/DEMANDE_TOURNOIS_04-12.md` (with the image `lot26-bracket-exemple.webp`). This is a report only:
no code, no migration, nothing in prod. The existing state was read in the repo's migrations.

## 0. What already exists (and what we reuse)

- **« Officiel » is kind `tournament`** in `calendar_events` (decision #49). The slot carries a match detail in
  `scrims`:
  - `bo_format` is bo1, bo3 or bo5; the opponent comes from `opponent_key`, which points to `team_scouting` with its `opgg_url`;
  - everything is written by `save_match_event` in one transaction.
- **A tournament event creates its team session on its own** (`auto_create_team_session` trigger).
  - `team_sessions.responsible_user_ids` gives « the session's responsible ».
  - `team_session_games` holds the session's games with their `match_json` (the full Riot match).
  - `teamSessionStatsCore` already counts our wins and losses from those bodies.
- **pg_cron is already in use**: about ten jobs (reminders every 15 min, session lifecycle every minute,
  daily checks), plus a purge of the cron history. Notifications go through `private.notify` and reach the Discord bot.
- **Logos**: public bucket `group-logos`, one folder per group (migration 20261119032543).

So **a tournament match is an « Officiel » slot (event + scrim + session)**, to which we add a tournament, a stage in
the bracket and a result. We don't create a second planning system.

## 1. Data model

All tables are scoped by `group_id`, with RLS. Sizes are given in §4.

### 1.1 `tournament_series`: saved names

A « tournament name » that is saved and offered again at the next deadlines.
- `id`, `group_id`, `name` (1 to 80 characters, unique per group without case), `logo_path` (in `group-logos`:
  `<group>/tournaments/<id>.webp`), `accent_color` (hex color computed by the app when the logo is uploaded:
  the shade for the trophy filter), `created_by`, `created_at`.
- Choosing « don't save » leaves `series_id = null` on the tournament: the name and logo stay on the tournament itself.

### 1.2 `tournaments`

- `id`, `group_id`, `series_id` (nullable), `name` and `logo_path`: a snapshot (the trophy room keeps the name of the
  day even if the series is renamed), `accent_color`.
- `kind`: `regular` or `oneshot`.
- `format`:
  - `single_elim`;
  - `double_elim`;
  - `pools_then_single`;
  - `pools_then_double`;
  - `league`: a regular tournament with no bracket, a final ranking typed in.
- `bracket_size`: 4, 8, 16, 32, 64 or 128 (the number of teams in the bracket, the power of 2 above);
  `grand_final_reset` (bool, see P4); `third_place_match` (bool, single elimination only, P5).
- `starts_on`, `ends_on` (dates). Regular tournament only: `games_per_week` (1 to 7), `reminder_weekday` (1 to 7,
  Monday = 1), `default_bo` (bo1, bo3 or bo5).
- `status`: `planned`, `ongoing`, `finished` or `cancelled`.
- `final_place_from`, `final_place_to` (e.g. 5 and 6): the final ranking.
  - It is pre-filled by the engine (§2) and confirmed or corrected by the manager.
  - Both null while the tournament is not finished.
- `created_by`, `created_at`, `updated_at`.

### 1.3 `tournament_matches`: our team's matches

- `id`, `tournament_id`, `group_id`.
- `calendar_event_id`: unique, `on delete set null`. A match can exist before its slot.
  The one-shot's « Organiser les games plus tard » button is a match with no stage and no opponent, attached to the
  big time block.
- Stage:
  - `phase`: `pool`, `upper`, `lower`, `grand_final` or `single`, plus `pool_name`
    (e.g. « Poule A ») for a pool;
  - `round_from_end`: 0 = final, 1 = semi, 2 = quarters, 3 = round of 16, 4 = round of 32, 5 = round of 64, 6 = round of 128.
    It is the user's menu (64e … finale) without being tied to a bracket size. In the lower bracket it also counts
    from the end (0 = final, 1 = semi, 2 = quarters, 3+ = « Tour n »).
- `opponent_team_id`: a team of the tournament, see 1.4. The BO stays in `scrims.bo_format` of the slot when there is
  one, otherwise `tournaments.default_bo`.
- Result: `our_score`, `their_score` (0 to 3); `result` (`win`, `loss`, `forfeit_win`, `forfeit_loss`, or null);
  `result_source` (`computed`, `session_lead`, `manager`); `result_set_by`, `result_set_at`.
  - Questions: `asked_lead_at`, `asked_manager_at`.
  - Pre-fill: `next_match_id` (the match the engine prepared after this one).

### 1.4 `tournament_teams`: the tournament's teams (one-shot; also the opponents of a regular tournament)

- `id`, `tournament_id`, `group_id`, `name` (1 to 80), `opponent_key` (the key of `team_scouting`: an existing team
  is reused and the dossiers keep working), `opgg_url` (same check as `team_scouting.opgg_url`).
- `players` (jsonb): at most 10 players, each with `{ riotId, role }`.
  - `riotId` is « Pseudo#TAG », 3 to 40 characters.
  - `role` is TOP, JUNGLE, MID, ADC, SUPPORT or SUB.
  - It is a jsonb array with a check, read by the « Équipe adverse » carousel.
- `pool_name` (nullable), `seed` (nullable).

### 1.5 `tournament_weeks`: regular tournament, one row per week handled

- `tournament_id`, `week_key` (date: the Monday, Europe/Paris), `state` (`reminded`, `skipped` or `scheduled`),
  `at`. Primary key `(tournament_id, week_key)`.
- It avoids a second reminder the same week, and remembers the « non » (nothing this week).

### 1.6 `tournament_player_records`: player record, snapshot

- `tournament_id`, `group_id`, `user_id` (nullable), `guest_id` (nullable), `puuid` (the API's, as elsewhere),
  `display_name` (snapshot).
- `games_played`: the player's games in the tournament's matches.
- `games_total`: the team's games in the tournament.
- Recomputed by the server each time a result changes, then frozen when the tournament goes to `finished`.
- Opacity on screen = `games_played / games_total`.
- Why a snapshot: the record survives a member leaving and a roster change. The player keeps the trophy even if they
  leave the group (P8).

### 1.7 Trophies

No table: the trophy follows from `tournaments.final_place_from` and `kind`:
- 1 = trophy (a regular asset and a one-shot asset), colored by `accent_color`;
- 2 or 3 = medal;
- beyond that = « Top x » (or « Top 5-6 », P6).

The Lobby trophy room, the personal trophy room and the « Palmarès » button on the cards read the same two tables:
`tournaments` and `tournament_player_records`.

## 2. The bracket engine: pure functions, in `src/lib/bracketCore.ts`

Pure TypeScript, tested with vitest, with no I/O. The server only stores what the app proposes and the manager
confirms.

```ts
type BracketFormat = 'single' | 'double'
interface BracketConfig { format: BracketFormat; size: 4 | 8 | 16 | 32 | 64 | 128; grandFinalReset: boolean; thirdPlaceMatch: boolean }
type Stage =
  | { phase: 'pool'; pool?: string }
  | { phase: 'single' | 'upper' | 'lower'; roundFromEnd: number }
  | { phase: 'grand_final'; reset?: boolean }
type Outcome = 'win' | 'loss'
type Next = { kind: 'match'; stage: Stage } | { kind: 'out'; placeFrom: number; placeTo: number } | { kind: 'champion' }

firstStage(config): Stage                    // first bracket round (upper bracket in double elimination)
nextStage(config, stage, outcome): Next      // the pre-fill after a result
stageLabel(config, stage, t): string         // « Quarts · winner bracket », « Tour 1 · loser bracket », « Grande finale »
lowerRounds(size) = 2 × (log2(size) − 1)     // 8 teams: 4 lower rounds (Tour 1, Quarts, Demi, Finale)
```

### 2.1 Double elimination, as in the image (8 teams)

| Stage | Win → | Loss → |
|---|---|---|
| Upper quarters | upper semi | lower Tour 1 |
| Upper semi | upper final | **lower quarters** (« défaite en demi du winner → quarts du loser ») |
| Upper final | grand final | lower final |
| Lower Tour 1 | lower quarters | out, **7-8** |
| Lower quarters | lower semi | out, **5-6** |
| Lower semi | lower final | out, **4** |
| Lower final | grand final | out, **3** |
| Grand final | **champion** | **2** (or a reset grand final, P4) |

General rules for N = 2^k teams:
- a loss in upper bracket round r drops to **lower round 1** when r = 1, otherwise to **lower round 2(r−1)**;
- the placement of a team knocked out in the lower bracket comes from the number of teams still alive after that
  round. The function computes it; no table per size.

Test cases taken from the image:
- JDG: W, W, L (lower final), W, L → **2**;
- Weibo: W, L (lower quarters), W, W, L → **3**;
- Top Esports: L, W (Tour 1), L → **5-6**;
- WE: L, L → **7-8**;
- BLG: W, W, W, W → **champion**.

### 2.2 Single elimination

Win → the next round; loss in round `roundFromEnd = e` → out, ranked **2^e + 1 to 2^(e+1)**:
- loss in the final → 2;
- loss in the semi → 3-4, or 3 / 4 if `thirdPlaceMatch` (P5);
- loss in the quarters → 5-8.

### 2.3 Pools, then a bracket

The app follows only **our** pool matches; there is no full pool table to type in (P10).
- At the end of the pools, the manager says « qualifiés » (or not) and the bracket's entry round.
- The engine offers `firstStage`.
- Out in the pools: the manager types in the final place (« Top 9 », say), or leaves « éliminés en poule ».

### 2.4 Choosing the format, and corrections

- The bracket type is asked when the tournament is created:
  - single / double elimination;
  - pools first or not;
  - number of teams in the bracket, which gives `size`.
- « D'autres formats existent » (Swiss rounds, groups of 3…): `league` format. The engine pre-fills nothing; the
  manager enters each stage by hand.
- **The manager can always change** the stage of the next match and the final ranking. The pre-fill only creates the
  next match with its stage; nothing is locked (request §1.1).

## 3. The result computed from the games, and the question when undetermined

- **The tournament games** are the session's custom games (Riot `queueId` 0, the tournament code) in
  `team_session_games` with status `fetched`.
  - Our side is that of the roster's puuids (members who play and guests, as in Lot 25).
  - The result is that side's `win` flag.
- **A determined result**: one side reaches the wins its format requires (BO1 → 1, BO3 → 2, BO5 → 3). That gives the
  result and the score (`result_source = 'computed'`).
- **An undetermined result**:
  - not enough games (a game not fetched);
  - more custom games than the BO allows (warm-up against the same team);
  - no session;
  - our roster not found.
- **The questions**:
  - at the end of the session (`team_sessions.status = 'ended'`), the session's responsibles, otherwise the event's
    creator, receive « La game de tournoi a-t-elle été gagnée ? » (notification `tournament_result_question`).
    If the session ends after 23:00 Paris time, the question waits until 10:00 the next day (P7);
  - 24 hours with no answer: the same question goes to the **referent manager**, otherwise to the managers and the owner
    (`asked_manager_at`).
- **The answer** goes through the RPC `set_tournament_match_result(match, result, our_score?, their_score?)`.
  - The person asked answers for that match only, and only while the result is undetermined.
  - The tournament managers (§5) can always correct.
- **Where the computation happens**: on the server, in SQL, over `match_json` (security definer, the cron job below)
  and on demand (« Recalculer » RPC). The result does not depend on the app version of the person looking (the same
  lesson as the weekly awards).

## 4. Weekly reminder, server side (pg_cron)

- **pg_cron is already in use**. An hourly job, `run_tournament_reminders()`, does:
  - for each **regular tournament** with status `ongoing`, today between `starts_on` and `ends_on`, the day =
    `reminder_weekday` (Europe/Paris) and the hour ≥ 10:00 (P9);
  - if **no tournament event** of that tournament exists this week, and no `tournament_weeks` row for that week:
    - notify the **referent manager** (otherwise the managers, P9): « Match de [nom] cette semaine ? »
      (`tournament_week_reminder`, data `{ tournamentId, name, weekKey, gamesPerWeek }`);
    - write `reminded`.
- **« Oui »** opens the form of a « Tournoi » event pre-filled (tournament, BO, attendees). Creating the event writes
  `scheduled`.
- **« Non »**: RPC `skip_tournament_week` → `skipped`, so no reminder this week.
- **The day**: the referent manager (and the tournament managers) change `reminder_weekday` through the tournament's
  RPC.
- The same hourly job runs the result questions of §3: `run_tournament_result_questions()`.
- **Cost: 0 €.**
  - Two hourly jobs, each a query on the ongoing tournaments of all groups (a few rows): nothing next to the
    per-minute job that already runs.
  - Tables of a few KB per tournament; logos of a few KB in an existing bucket.
  - Everything stays within the Pro plan.

## 5. Rights

| Action | Proposal |
|---|---|
| Create or edit a tournament, a series, the teams, the stages, the final ranking, the reminder day | owner, **managers** (referent included), **head coach** = new `private.can_manage_tournaments`. Not the assistant coach, nor the captain (P1) |
| Create the tournament slots in the Planning | unchanged: `can_edit_calendar` (owner, managers, head coach, captain). The slot is linked to a tournament by the RPC `save_tournament_match` |
| Answer the result question | the person asked, for that match only, while it is undetermined; `can_manage_tournaments` always |
| Read the tournaments, the matches and the Lobby trophy room | the group's members |
| Read the opponent teams (OP.GG, players) | the group's members (P2: today `team_scouting` is read by the staff only) |
| Read a player's record | the group's members for that group's tournaments; **the player themselves** for theirs across all groups (personal trophy room, P8 / P11) |

Everything is written through security definer RPCs: `save_tournament`, `save_tournament_match`,
`set_tournament_match_result`, `skip_tournament_week`, `finish_tournament`. Clients get no direct INSERT / UPDATE on
these tables (the Lot 25 lesson, Cyber L2).

## 6. Compatibility with the beta.36

- « Officiel » keeps kind `tournament`: the beta.36 shows a tournament match as an « Officiel » slot, with its scrim,
  its session and its games. Nothing breaks.
- The beta.36 ignores the new tables.
  - A tournament slot it creates has no `tournament_match`: the new app shows it « à rattacher à un tournoi ».
  - Deleting a slot keeps the match (`on delete set null`) and its result.
- The new notification types (`tournament_week_reminder`, `tournament_result_question`) show as a raw i18n key on the
  beta.36, as in Lot 25. Advice:
  - apply the migration together with the beta that has the screens;
  - turn on the cron jobs only afterwards (a separate migration step, or a `tournaments_reminders_enabled` setting in a
    private config table).

## 7. Points to decide by the user

- **P1, managing tournaments**: owner, managers, head coach (recommended)? Should the captain or the assistant coach
  also be able to?
- **P2, the opponents' OP.GG and players**: readable by the whole team (recommended, to prepare the matches), or by the
  staff only like the scouting today?
- **P3, double elimination**: lower-bracket loss = out (recommended, as in the image)?
- **P4, a grand final with « reset »** (the lower-bracket team must win twice): an option per tournament, off by
  default (recommended)?
- **P5, a third-place match in single elimination**: an option per tournament (recommended), otherwise « Top 3-4 »?
- **P6, a shared place**: show « Top 5-6 » (recommended) or « Top 5 »?
- **P7, the result question**: at the end of the session, or the next day at 10:00 when the session ends after 23:00
  (recommended)? Before escalating to the manager: 24 h (recommended)?
- **P8, a player who leaves the group**:
  - keeps their trophies in their personal trophy room (recommended);
  - stays in the group's trophy room under their name of the time (recommended).
  - Deleting the group erases its tournaments: should the personal record survive it, as a snapshot (recommended),
    or not?
- **P9, the reminder**: at what time on the chosen day (recommended: 10:00 Paris time)? With no referent manager,
  who gets it (recommended: the managers, otherwise the owner)?
- **P10, pools**: follow only our matches, with the manager saying « qualifiés » (recommended), or type in the whole
  pool table?
- **P11, the personal trophy room in the profile**: visible to the player and the members of their groups
  (recommended), or to the player only?
- **P12, a tournament's logo**: uploaded by the tournament managers, 256 px WebP like the group logo (recommended)?

## 8. Next steps

1. The user settles the points above.
2. Graphic: the mock-up (trophy room, form, bracket).
3. Back:
   - the migration (tables, RPCs, RLS, the two cron jobs disabled at first) and its rollback;
   - `bracketCore.ts` and its vitest tests (the image's cases plus 4 to 128 teams);
   - the server-side result computation;
   - SQL tests on PGlite, as for Lot 25.
4. Cyber review.
5. Front: the screens.
6. Go to prod with the corresponding beta.
