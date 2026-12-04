# Scrim streak → electric aura in the Lobby — Back report (05/12/2026)

The user's request (05/12): an electric aura on all the team's cards in the Lobby, whose intensity grows with the
number of scrims WON in a row (scrims are counted, not games). This is a report only: no code, no migration.

## 1. Where the notion of « scrim » lives

- **Planning:** a slot of kind `scrim` in `calendar_events`. Its match details are in `scrims` (`bo_format`, opponent,
  `status` planned / done / cancelled).
- **Team sessions:** each scrim slot creates its session (`auto_create_team_session` trigger, on `team_sessions`).
  Its games are in `team_session_games`, each with its full Riot body (`match_json`).
- **« Scrim » tag in Team sessions:** the session's kind comes from its slot (`teamSessionHistoryCore.sessionKindOf`).
  The history already gives each session its wins and losses, computed on the side of our players.
- **A single source** therefore: a scrim = a team session whose slot is of kind `scrim`. Flex, tournaments and meetings
  are excluded.

## 2. When a scrim counts as won

- **Proposed rule:**
  - a scrim is **won** if the session has more games won than lost;
  - it is **lost** if it has more games lost;
  - a **tie** (2-2 for example) is **neutral**: it doesn't count and doesn't break the streak (the point to decide).
- **The streak** = the number of scrims won in a row since the last lost scrim, the most recent first.
- **Games counted:** the session's custom games, on the side of the roster's players, the same rule as the tournaments
  of Lot 26. A session with no counted game (cancelled scrim, games not fetched yet) is ignored.

## 3. Where to compute it

**Recommended: on the client, from data already shared.**
- The sessions and their games are on Supabase, readable by every member of the group (RLS on `team_sessions` and
  `team_session_games`).
- The history (`teamSessionHistoryCore`) already gives the kind and the wins / losses of each session.
- A pure function `scrimStreak(rows)` is enough: **no migration**, Supabase cost **zero**.
- Every PC reads the same server rows, so they all get the same streak. That's not the weekly awards case, where each
  PC computed from its own local data.

**Server-side alternative:** a SQL view or function, only if the web or the Discord bot needs it without loading the
history. That would be a read-only security definer function, at no extra cost either. Not needed today.

## 4. What the other members see

- The streak is **the team's**: the same aura on all the roster's cards, for every member who opens the Lobby.
- The usual RLS is enough: only the group's members read its sessions and games. Nothing is exposed outside the group.

## 5. Edge cases

- **Scrim with subs:** it counts. Our side is the one where the roster's players are, guests included. A scrim with no
  roster player found (a game not linked to the team) is ignored.
- **Scrim in progress:** it doesn't count until its session is closed (`status = 'ended'`); the streak doesn't move
  during the scrim.
- **Several groups:** one streak per group, computed from that group's sessions. A player who is in two teams has, in
  each team's Lobby, that team's aura.
- **Missing or late games:** the scrim is ignored as long as no game is counted. It is counted as soon as its games
  arrive.
- **Ladder of intensity:** for Graphic and Front (for example 2, 3, 5, 8 or more scrims). The function only provides the
  number.

## Point to decide (user)

- Does a tie (as many games won as lost) **break** the streak, or is it **neutral**? Recommendation: neutral.
