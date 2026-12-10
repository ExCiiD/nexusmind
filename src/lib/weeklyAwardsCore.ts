/**
 * Weekly awards of a team roster (Coaching & Management → Espace d'équipe):
 *  - MVP: the best stats of the team over the week,
 *  - Grinder: the most Solo/Duo LP won over the week,
 *  - Addicted (30/11): the most games played over the week, every queue,
 * with their streaks and totals. A player can hold several at once: their award
 * set picks a combo frame (MVP + Grinder, MVP + Addicted, Grinder + Addicted, all
 * three). The flame grows with the player's longest active streak, any award. The player cards draw them as frames, and an
 * aura when a player keeps winning.
 *
 * Pure: week boundaries, the score of one game, the weekly rankings, the LP
 * won, the holders and streaks. The IO (Riot calls, rank snapshots, the
 * stored history, the schedule) is electron/main/weeklyAwards.ts.
 *
 * ## Weeks
 * Monday 00:00 to the next Monday 00:00 in AWARD_WEEK_TZ (Europe/Paris, 04/12: the same on every PC). A week is
 * named by its Monday, "2026-11-16" (its key). Games belong to the week they started in.
 *
 * ## MVP score of one game (0–100), `scoreLobby`
 * Six stats, each read against the lobby:
 *   KDA            (kills + assists) / max(1, deaths)
 *   KP             (kills + assists) / kills of the player's team
 *   damage share   damage to champions / the team's damage to champions
 *   gold/min, CS/min (lane minions + jungle monsters), vision score/min
 * 1. Every player's stat is divided by the median of the role they played
 *    (ROLE_NORMS): a support's 2.5 vision/min and a mid laner's 0.7 both read
 *    1.0, a support's 1 CS/min is as normal as an ADC's 7.6.
 * 2. The player's percentile on that ratio among the other players of the
 *    lobby: 0 = lowest, 1 = highest, ties count half. It follows the pace and
 *    length of the game (a bloody game raises every KDA).
 * 3. The six percentiles are summed with the weights of the role played
 *    (ROLE_WEIGHTS, each row sums to 1: vision and KP first for a support, no
 *    CS; damage, CS and gold first for an ADC…) and scaled to 90.
 * 4. That stat part is stretched around 45 by the role's ROLE_SPREAD (then
 *    kept within 0–90), so every role spreads alike: an ADC's stats rise and
 *    fall together (a fed ADC tops every stat), a support's much less, and
 *    without it a great support game would score 8 points under a great ADC
 *    game. A win adds WIN_BONUS (10).
 * A player at their role's median on every stat in a lobby of median players
 * scores 45 (55 in a win), whatever the role. Measured on the 3,032 ranked
 * games cached in the development database (30,320 performances, Nov. 2026):
 * every role averages 49.4 to 50.1, with the same spread (standard deviation
 * of the stat part 18.3 to 18.5) and the same top 10 % (above 76.5 to 78.7).
 * Wins average 61, losses 38. Over 3+ games, a player's average is above 64
 * one time in ten.
 * Scored: Solo/Duo (420) and Flex (440) on Riot's history, and every team session game (customs: scrims, tournament
 * matches) except Solo/Duo. Not normal draft (400): its MMR is separate and players try champions there.
 * Remakes (under 5 minutes, or ended by an early surrender vote) never count.
 *
 * ## Score compared to the same result (06/12, rule 4), `resultPercentile`
 * The lobby score above is the raw measure (`GameScore.raw`, the progress page's). The MVP reads it against the
 * reference games WITH THE SAME RESULT: a loss against losses, a win against wins (RESULT_REFERENCE), as a percentile
 * 0–100. Before, a win added 10 points, so a strong player in a week of losses read 49 while the weakest of a week of
 * wins read 55. Now a loss at the losers' top 25 % reads 75, a win at the winners' top 10 % reads 90.
 *
 * ## MVP of the week, `mvpRace`
 * Team games only, never Solo/Duo (#46, 20/11/2026; DECISIONS 06/12 « MVP = parties d'équipe uniquement, jamais la
 * SoloQ »), `mvpTeamGames`:
 *  - every team session game (team_session_games: scrims, tournament matches, flex played in a session), custom
 *    games (queue 0) included, for the roster's players on the team's side (`sessionGameScores`); a custom game often
 *    has no position: the player's roster lane is used. A custom game counts only when its team side is roster players
 *    alone, MVP_CUSTOM_MIN_ROSTER (4) or more (DECISIONS 06/12: a scrim with an outside player is not the team's);
 *  - a Flex game outside a session when at least MVP_MIN_TOGETHER (3) members of the roster played it on the same side
 *    (`teamGamesOnly`): it is « flex jouée en équipe », the decision's own words, and a team rarely opens a session
 *    for an evening of flex;
 *  - Solo/Duo never (a duo at most, never a team).
 * The average score of the player's team games of the week, MVP_MIN_GAMES (3) minimum.
 * Equal averages (to 0.1) go to the player with more games. A roster with
 * fewer than 3 known players has no MVP.
 *
 * ## Grinder of the week, `grinderWeek`
 * Riot keeps no LP history: the rank is read at start, every few hours and
 * whenever the app reads ranks, and stored (RankSnapshot). Every reading is a
 * point on one LP scale (rankCore.ladderScore: 400 per tier, 100 per
 * division, LP; from Master up, LP only).
 * LP won = the week's last reading minus the baseline. The baseline is the
 * last reading before the week, if it was taken at most BASELINE_MAX_AGE_MS
 * (7 days) before the week starts, else the week's first reading. A reading
 * with fewer games than the one before means ranks were reset (new split):
 * the baseline moves to it. +GRINDER_MIN_LP (1) minimum to win, equal LP goes
 * to the player with more games.
 *
 * ## Addicted of the week, `addictedRace` (30/11)
 * Games played that week, every queue (Solo/Duo, Flex, normals, ARAM, Arena…),
 * remakes (under 5 minutes) left out. ADDICTED_MIN_GAMES (5) minimum to win.
 * Equal counts go to the player with more Solo/Duo and Flex games, then by
 * member id, like the other two. Read from the same stored games as the MVP
 * (PlayerGameScore, the other queues with a null score).
 *
 * ## Holders, `buildWeeklyAwards`
 * 05/12: each award goes to the current week's qualified leader, live (the frame
 * follows the week as it is played). Until someone qualifies, last week's
 * winner keeps it. Streak = consecutive weeks won, ending with the one shown; a
 * week without a result breaks it. Results are matched to today's roster by
 * member, else by PUUID (a player removed then added back keeps their history).
 */

import { normalizeRole } from './teamIdentity'
import { ROLES, type Role } from './championRoles'

// ── Contract (re-exported by src/lib/ipc.ts) ───────────────────────────────

export type AwardKind = 'mvp' | 'grinder' | 'addicted'
export const AWARD_KINDS: readonly AwardKind[] = ['mvp', 'grinder', 'addicted']

/** The combo frame of a player holding two or three awards this week (null: one or none). */
export type AwardCombo = 'mvp+grinder' | 'mvp+addicted' | 'grinder+addicted' | 'all'

export interface AwardSet {
  /** The awards the player holds now, in AWARD_KINDS order. */
  kinds: AwardKind[]
  combo: AwardCombo | null
}

export interface AwardStreaks {
  /** Weeks in a row holding each award, up to the shown week (0: not held now). */
  byKind: Record<AwardKind, number>
  /** The longest of them, which drives the flame (awardFlame.flameTier). Null when no award is held. */
  longest: { kind: AwardKind; weeks: number } | null
}

export interface AwardHolder {
  kind: AwardKind
  /** TeamMember.id */
  memberId: string
  /** ISO date (toISOString) of the local Monday 00:00 that starts the award's week. */
  weekStart: string
  /** true: leader of the current, unfinished week. */
  live: boolean
  /** mvp: score 0–100 · grinder: LP gained · addicted: games played, every queue */
  value: number
  /** Games counted that week (grinder: Solo/Duo games between the two readings · addicted: its Solo/Duo and Flex games). */
  games: number
  /** Consecutive weeks won, ending with this one (≥ 1). */
  streak: number
  /**
   * 05/12 (« explique 49 pts sur 3 parties, et à combien de points les autres sont du MVP »): the ranking of the award's
   * week, best first, roster members only (the holder included). Empty when the stored week kept none.
   */
  race: AwardRaceEntry[]
}

export interface AwardRaceEntry {
  memberId: string
  value: number
  games: number
}

export interface WeeklyAwards {
  /** At most one per kind. */
  holders: AwardHolder[]
  /** Completed weeks won, by memberId (every roster member, zeros included). */
  totals: Record<string, AwardTotals>
  /** 30/11: what each roster member holds now and their combo frame (every member, empty sets included). */
  sets: Record<string, AwardSet>
  /** 30/11: each roster member's active streaks per award and the longest (the flame). */
  streaks: Record<string, AwardStreaks>
  /** Current week, best first. mvp: players with a counted game (qualified
   *  ones first, MVP_MIN_GAMES) · grinder: players with a Solo/Duo reading
   *  this week who played or moved. */
  race: Record<AwardKind, AwardRaceEntry[]>
  computedAt: string
}

// ── Rules ──────────────────────────────────────────────────────────────────

/** Ranked queues: scored from Riot's history (Solo/Duo and Flex), the Addicted's tie-break. */
export const AWARD_QUEUE_IDS: readonly number[] = [420, 440]
/**
 * DECISIONS 06/12 (Cyber LA3, « les scrims qui contiennent que les joueurs inscrits dans le groupe (titulaires, sub ou
 * essais) dans l'équipe alliée. 4 joueurs du groupe minimum »): a custom game counts for the MVP only when every player
 * of the team's side is a roster player, and at least this many.
 */
export const MVP_CUSTOM_MIN_ROSTER = 4
/** Solo/Duo: never counts for the MVP (DECISIONS 06/12). */
export const SOLO_QUEUE_ID = 420
/** Flex: counts for the MVP when played as a team (MVP_MIN_TOGETHER, or in a team session). */
export const FLEX_QUEUE_ID = 440
/** Shorter games are remakes. */
export const MIN_GAME_SECONDS = 300
export const MVP_MIN_GAMES = 3
/** Members of the roster who must have played a game on the same side for it to count for the MVP (a team game). */
export const MVP_MIN_TOGETHER = 3
/**
 * Bumped when the MVP rule changes: the weeks stored under an older rule are computed again (electron/main/
 * weeklyAwards.ts). 2: team games only (#46). 3 (04/12): weeks in AWARD_WEEK_TZ, computed with the group's roster and
 * stored only when it is complete (the weeks frozen with a partial roster are computed again). 4 (06/12): team games
 * only (session games and customs in, Solo/Duo out) and the score read against the same result. A bump needs a migration
 * raising private.weekly_awards_rule_max() (Cyber W2): the shared table refuses a higher rule
 * (supabase/migrations/20261206200000_group_live_awards.sql raises it to 4).
 */
export const MVP_RULE_VERSION = 4
/**
 * Counter-audit N1 (10/12): production refuses a rule above private.weekly_awards_rule_max(), 3 until
 * 20261206200000_group_live_awards is applied. Refused there, a week is computed and shared under this rule (Solo/Duo
 * and Flex team games, the lobby score) and rule MVP_RULE_VERSION is tried again later (electron/main/cloud/
 * weeklyAwardsShared.ts, sharedWeekRule); the server replaces an older rule's week, so the group moves on to rule 4.
 */
export const MVP_RULE_FALLBACK = 3
export const GRINDER_MIN_LP = 1
/** Addicted: games of the week, every queue, needed to win. */
export const ADDICTED_MIN_GAMES = 5
/** Points of 100 that a win adds to a game's score. */
export const WIN_BONUS = 10
/** Bump when the per-game score changes: stored scores are computed again. 2 (06/12): `score` is the same-result percentile. */
export const MVP_SCORE_VERSION = 2

export const HOUR_MS = 3_600_000
export const DAY_MS = 24 * HOUR_MS
/** A reading older than this before the week starts no longer says where the
 *  player stood when it started (the app was closed for a long time). */
export const BASELINE_MAX_AGE_MS = 7 * DAY_MS
/** A week's result is stored this long after it ends, once the games that
 *  ended around midnight are on Riot's match history. Until then it is
 *  computed again on every read. */
export const FINALIZE_GRACE_MS = 3 * HOUR_MS
/** Completed weeks the history covers: the last 4 on the first run, from the
 *  match history (the Grinder needs readings, so it starts with the app). */
export const BACKFILL_WEEKS = 4

// ── Weeks ──────────────────────────────────────────────────────────────────

/**
 * 04/12/2026 (DECISIONS 04/12, docs/notes/RAPPORT_CADRES_HEBDO_04-12.md): the time zone of the award weeks, the same on
 * every PC of a group. Before, each PC used its own clock: a game played on Sunday at 22:00 in France fell in the next
 * week on a PC set to Mauritius (UTC+4). One line to change; the shared table checks the same zone
 * (private.award_week_end in supabase/migrations/20261204120000_group_weekly_awards.sql): change both together.
 */
export const AWARD_WEEK_TZ = 'Europe/Paris'

const pad2 = (n: number) => String(n).padStart(2, '0')

const wallFormats = new Map<string, Intl.DateTimeFormat>()
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** The wall clock of instant `t` in `tz`: year, month 1–12, day, time, and the weekday (0 = Monday). */
function wallClock(t: number, tz: string): { y: number; m: number; d: number; h: number; mi: number; s: number; dow: number } {
  let f = wallFormats.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', weekday: 'short',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    })
    wallFormats.set(tz, f)
  }
  const p: Record<string, string> = {}
  for (const part of f.formatToParts(new Date(t))) p[part.type] = part.value
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, mi: Number(p.minute), s: Number(p.second), dow: WEEKDAYS.indexOf(p.weekday) }
}

/** How far `tz` is ahead of UTC at instant `t`, ms. */
function zoneOffset(t: number, tz: string): number {
  const w = wallClock(t, tz)
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s) - Math.floor(t / 1000) * 1000
}

/** The instant of a wall-clock time in `tz` (month 0–11, like Date). Daylight-saving changes included. */
export function zonedTime(y: number, month0: number, d: number, h = 0, mi = 0, s = 0, tz: string = AWARD_WEEK_TZ): Date {
  const wall = Date.UTC(y, month0, d, h, mi, s)
  const first = wall - zoneOffset(wall, tz)
  return new Date(wall - zoneOffset(first, tz))
}

const keyOfUtcDate = (u: Date) => `${u.getUTCFullYear()}-${pad2(u.getUTCMonth() + 1)}-${pad2(u.getUTCDate())}`

/** "2026-11-16": the Monday (AWARD_WEEK_TZ) of the week `t` falls in. */
export function weekKeyOf(t: number | Date): string {
  const w = wallClock(new Date(t).getTime(), AWARD_WEEK_TZ)
  return keyOfUtcDate(new Date(Date.UTC(w.y, w.m - 1, w.d - w.dow)))
}

/** Monday 00:00 (AWARD_WEEK_TZ) of the week `t` falls in. */
export function weekStartOf(t: number | Date): Date {
  return weekStartFromKey(weekKeyOf(t))
}

function parseWeekKey(key: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!m) throw new Error(`Invalid week key: ${key}`)
  return [Number(m[1]), Number(m[2]) - 1, Number(m[3])]
}

/** Monday 00:00 (AWARD_WEEK_TZ) of a week key. */
export function weekStartFromKey(key: string): Date {
  const [y, m, d] = parseWeekKey(key)
  return zonedTime(y, m, d)
}

/** The week `n` weeks after (before, when negative) `key`. Calendar days, so
 *  a daylight-saving change never shifts the Monday. */
export function shiftWeekKey(key: string, n: number): string {
  const [y, m, d] = parseWeekKey(key)
  return keyOfUtcDate(new Date(Date.UTC(y, m, d + 7 * n)))
}

/** [start, end) of a week in ms. */
export function weekRange(key: string): { start: number; end: number } {
  return { start: weekStartFromKey(key).getTime(), end: weekStartFromKey(shiftWeekKey(key, 1)).getTime() }
}

/**
 * Completed weeks the stored history still lacks, oldest first, among the
 * BACKFILL_WEEKS weeks before the current one. `finalizable`: its end is
 * FINALIZE_GRACE_MS behind, so its result can be stored.
 */
export function pendingWeeks(now: number, stored: ReadonlySet<string>): Array<{ key: string; finalizable: boolean }> {
  const current = weekKeyOf(now)
  const out: Array<{ key: string; finalizable: boolean }> = []
  for (let i = BACKFILL_WEEKS; i >= 1; i--) {
    const key = shiftWeekKey(current, -i)
    if (stored.has(key)) continue
    out.push({ key, finalizable: now >= weekRange(key).end + FINALIZE_GRACE_MS })
  }
  return out
}

// ── MVP score of one game ──────────────────────────────────────────────────

/** The app's role list (championRoles.ts): one set of MVP weights per role. */
export const SCORE_ROLES: readonly Role[] = ROLES
export type ScoreRole = Role
export const SCORE_METRICS = ['kda', 'kp', 'damage', 'gold', 'cs', 'vision'] as const
export type ScoreMetric = (typeof SCORE_METRICS)[number]
type MetricRow = Record<ScoreMetric, number>

/**
 * Median of each stat per role, measured on the 3,032 Solo/Duo and Flex
 * games cached in the development database (Nov. 2026, 6,064 performances
 * per role). `ANY`: all roles, for a player Riot gave no position.
 */
export const ROLE_NORMS: Record<ScoreRole | 'ANY', MetricRow> = {
  TOP: { kda: 1.83, kp: 0.355, damage: 0.216, gold: 411, cs: 7.16, vision: 0.82 },
  JUNGLE: { kda: 2.67, kp: 0.514, damage: 0.189, gold: 446, cs: 6.73, vision: 0.88 },
  MID: { kda: 2.22, kp: 0.436, damage: 0.226, gold: 418, cs: 7.19, vision: 0.71 },
  ADC: { kda: 2.24, kp: 0.478, damage: 0.233, gold: 479, cs: 7.58, vision: 0.62 },
  SUPPORT: { kda: 2.71, kp: 0.553, damage: 0.102, gold: 309, cs: 1.05, vision: 2.54 },
  ANY: { kda: 2.33, kp: 0.469, damage: 0.198, gold: 413, cs: 6.77, vision: 0.84 },
}

/** What each role is judged on; each row sums to 1. */
export const ROLE_WEIGHTS: Record<ScoreRole | 'ANY', MetricRow> = {
  TOP: { kda: 0.2, kp: 0.1, damage: 0.25, gold: 0.15, cs: 0.2, vision: 0.1 },
  JUNGLE: { kda: 0.2, kp: 0.25, damage: 0.15, gold: 0.1, cs: 0.15, vision: 0.15 },
  MID: { kda: 0.2, kp: 0.15, damage: 0.25, gold: 0.15, cs: 0.15, vision: 0.1 },
  ADC: { kda: 0.2, kp: 0.1, damage: 0.3, gold: 0.15, cs: 0.2, vision: 0.05 },
  SUPPORT: { kda: 0.2, kp: 0.3, damage: 0.1, gold: 0.05, cs: 0, vision: 0.35 },
  ANY: { kda: 0.2, kp: 0.2, damage: 0.2, gold: 0.15, cs: 0.15, vision: 0.1 },
}

/**
 * Stretch of the stat part around 45 per role: 18.4 (the roles' mean standard
 * deviation of the stat part) / the role's own, measured on the same games
 * (top 19.6, jungle 17.8, mid 18.5, ADC 20.3, support 15.8).
 */
export const ROLE_SPREAD: Record<ScoreRole | 'ANY', number> = {
  TOP: 0.94,
  JUNGLE: 1.03,
  MID: 0.99,
  ADC: 0.91,
  SUPPORT: 1.16,
  ANY: 1,
}

/** One player of a game, as the score reads it. */
export interface LobbyPlayer {
  puuid: string
  teamId: number
  role: ScoreRole | null
  win: boolean
  kills: number
  deaths: number
  assists: number
  /** Damage to champions. */
  damage: number
  gold: number
  /** Lane minions + jungle monsters. */
  cs: number
  vision: number
}

/** TOP / JUNGLE / MID / ADC / SUPPORT from Riot's position names (or ours). */
export function toScoreRole(position: unknown): ScoreRole | null {
  const role = normalizeRole(typeof position === 'string' ? position : '')
  return (SCORE_ROLES as readonly string[]).includes(role) ? (role as ScoreRole) : null
}

/** Share of `others` below `value`, ties counting half: 0 = lowest, 1 = highest.
 *  Values within a billionth of each other are ties (divisions by the role
 *  norms leave rounding noise). */
export function lobbyPercentile(value: number, others: readonly number[]): number {
  if (others.length === 0) return 0.5
  const tolerance = 1e-9 * Math.max(1, Math.abs(value))
  let below = 0
  for (const o of others) {
    if (Math.abs(o - value) <= tolerance) below += 0.5
    else if (o < value) below += 1
  }
  return below / others.length
}

const round1 = (v: number) => Math.round(v * 10) / 10

/** The six stats of a player, divided by the median of the role they played. */
function normalizedStats(p: LobbyPlayer, teamKills: number, teamDamage: number, minutes: number): MetricRow {
  const norm = ROLE_NORMS[p.role ?? 'ANY']
  const raw: MetricRow = {
    kda: (p.kills + p.assists) / Math.max(1, p.deaths),
    kp: teamKills > 0 ? (p.kills + p.assists) / teamKills : 0,
    damage: teamDamage > 0 ? p.damage / teamDamage : 0,
    gold: p.gold / minutes,
    cs: p.cs / minutes,
    vision: p.vision / minutes,
  }
  const out = {} as MetricRow
  for (const m of SCORE_METRICS) out[m] = raw[m] / norm[m]
  return out
}

/**
 * MVP score (0–100, one decimal) of `puuid` in a game of `minutes`; null when
 * they aren't in the lobby or the lobby has nobody else. See the module doc.
 */
export function scoreLobby(lobby: readonly LobbyPlayer[], puuid: string, minutes: number): number | null {
  const meIndex = lobby.findIndex((p) => p.puuid === puuid)
  if (meIndex < 0 || lobby.length < 2 || !(minutes > 0)) return null
  const kills = new Map<number, number>()
  const damage = new Map<number, number>()
  for (const p of lobby) {
    kills.set(p.teamId, (kills.get(p.teamId) ?? 0) + p.kills)
    damage.set(p.teamId, (damage.get(p.teamId) ?? 0) + p.damage)
  }
  const stats = lobby.map((p) => normalizedStats(p, kills.get(p.teamId) ?? 0, damage.get(p.teamId) ?? 0, minutes))
  const me = lobby[meIndex]
  const mine = stats[meIndex]
  const others = stats.filter((_, i) => i !== meIndex)
  const weights = ROLE_WEIGHTS[me.role ?? 'ANY']
  let sum = 0
  for (const m of SCORE_METRICS) {
    if (weights[m] > 0) sum += weights[m] * lobbyPercentile(mine[m], others.map((o) => o[m]))
  }
  const statMax = 100 - WIN_BONUS
  const statPart = statMax / 2 + ROLE_SPREAD[me.role ?? 'ANY'] * (statMax * sum - statMax / 2)
  return round1(Math.min(statMax, Math.max(0, statPart)) + (me.win ? WIN_BONUS : 0))
}

export interface GameScore {
  matchId: string
  queueId: number
  /** Game start, ms. */
  playedAt: number
  durationSec: number
  /** The position the player had (null: Riot gave none). */
  role: ScoreRole | null
  win: boolean
  /** 0–100, the MVP's measure: `raw` read against the games of the same result (resultPercentile); null when the game
   *  doesn't count (other queue, remake). */
  score: number | null
  /** 0–100, the lobby score (scoreLobby, win bonus included); null like `score`. */
  raw: number | null
}

// ── Score compared to the same result (06/12) ──────────────────────────────

/**
 * Raw lobby scores (scoreLobby) at every 5th percentile (0, 5, … 100) of the reference performances, by result.
 * How measured (06/12/2026): every Solo/Duo and Flex game cached in the development database (4,123 games by then,
 * the 3,032 of the norms included), all ten players scored with the rule-3 lobby score: 20,615 wins (mean 61.4) and
 * 20,615 losses (mean 38.3). scratchpad script: scoreGame on each MatchCache body, sorted, linear quantiles.
 */
export const RESULT_REFERENCE: Readonly<Record<'win' | 'loss', readonly number[]>> = {
  win: [10, 31.8, 38.2, 42.6, 46.1, 49.3, 52.1, 54.5, 57.3, 59.7, 62.2, 64.4, 66.9, 69.5, 71.8, 74.3, 77.3, 80.2, 83.7, 87.8, 100],
  loss: [0, 11.4, 15.9, 19.5, 22.4, 25.3, 27.7, 30.1, 32.6, 35.1, 37.5, 40, 42.7, 45.5, 48, 50.9, 53.9, 57.4, 61.8, 67.6, 90],
}

/**
 * The percentile (0–100, one decimal) of a raw lobby score among the reference games with the same result, linear
 * between the knots. A loss of 48 (the losers' top 25 %) reads 75, a win of 84 reads 90.
 */
export function resultPercentile(raw: number, win: boolean): number {
  const knots = RESULT_REFERENCE[win ? 'win' : 'loss']
  const step = 100 / (knots.length - 1)
  if (!(raw > knots[0])) return 0
  if (raw >= knots[knots.length - 1]) return 100
  let i = 1
  while (raw > knots[i]) i++
  const lo = knots[i - 1]
  const hi = knots[i]
  const frac = hi > lo ? (raw - lo) / (hi - lo) : 1
  return round1(step * (i - 1 + frac))
}

/**
 * The raw lobby score back from its same-result percentile (resultPercentile's inverse, linear between the same knots).
 * The stored scores are percentiles (MVP_SCORE_VERSION 2); rule 3 read the raw score. Exact between the knots; a
 * percentile of 0 or 100 gives the knot at the end (the lowest or highest reference).
 */
export function rawFromPercentile(percentile: number, win: boolean): number {
  const knots = RESULT_REFERENCE[win ? 'win' : 'loss']
  const n = knots.length - 1
  if (!(percentile > 0)) return knots[0]
  if (percentile >= 100) return knots[n]
  const x = percentile / (100 / n)
  const i = Math.floor(x)
  return round1(knots[i] + (knots[i + 1] - knots[i]) * (x - i))
}

/**
 * Rule 3's MVP games (MVP_RULE_FALLBACK): the Solo/Duo and Flex games played by MVP_MIN_TOGETHER roster players on the
 * same side, scored with the raw lobby score (rebuilt from the stored percentile).
 */
export function mvpRule3Games<T extends TeamGameScore>(stored: readonly T[]): TeamGameScore[] {
  return teamGamesOnly(stored
    .filter((g) => AWARD_QUEUE_IDS.includes(g.queueId) && g.score !== null)
    .map((g) => ({ puuid: g.puuid, matchId: g.matchId, queueId: g.queueId, win: g.win, score: rawFromPercentile(g.score as number, g.win) })))
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

function lobbyPlayerOf(p: any): LobbyPlayer | null {
  if (!p || typeof p !== 'object' || typeof p.puuid !== 'string' || !p.puuid) return null
  return {
    puuid: p.puuid,
    teamId: num(p.teamId),
    role: toScoreRole(p.teamPosition) ?? toScoreRole(p.individualPosition),
    win: p.win === true,
    kills: num(p.kills),
    deaths: num(p.deaths),
    assists: num(p.assists),
    damage: num(p.totalDamageDealtToChampions),
    gold: num(p.goldEarned),
    cs: num(p.totalMinionsKilled) + num(p.neutralMinionsKilled),
    vision: num(p.visionScore),
  }
}

/**
 * Score of `puuid` in a match-v5 body. Null when the body can't be read or
 * the player isn't in it; `score` null when the game doesn't count.
 * `queues`: the queues scored ('any': every queue, the team session games). `rosterRole`: the player's lane on the
 * roster, used when the game gives none, and in custom games (queue 0), whose positions the app only guesses.
 */
export function scoreGame(match: unknown, puuid: string, queues: readonly number[] | 'any' = AWARD_QUEUE_IDS, rosterRole?: ScoreRole | null): GameScore | null {
  const body = match as { metadata?: { matchId?: unknown }; info?: any } | null
  const info = body?.info
  if (!info || typeof info !== 'object' || !Array.isArray(info.participants)) return null
  const matchId = typeof body?.metadata?.matchId === 'string'
    ? body.metadata.matchId
    : info.platformId && info.gameId ? `${info.platformId}_${info.gameId}` : null
  if (!matchId) return null
  const raw = info.participants.find((p: any) => p?.puuid === puuid)
  const lobby = (info.participants as unknown[]).map(lobbyPlayerOf).filter((p): p is LobbyPlayer => p !== null)
  const me = lobby.find((p) => p.puuid === puuid)
  if (!raw || !me) return null

  const queueId = num(info.queueId)
  if (rosterRole && (queueId === 0 || !me.role)) me.role = rosterRole
  // Riot gave milliseconds before patch 11.20; no game lasts 20,000 seconds.
  let durationSec = num(info.gameDuration)
  if (durationSec > 20_000) durationSec /= 1000
  const remake = durationSec < MIN_GAME_SECONDS || raw.gameEndedInEarlySurrender === true
  const counted = (queues === 'any' || queues.includes(queueId)) && !remake
  const rawScore = counted ? scoreLobby(lobby, puuid, durationSec / 60) : null
  return {
    matchId,
    queueId,
    playedAt: num(info.gameStartTimestamp) || num(info.gameCreation),
    durationSec: Math.round(durationSec),
    role: me.role,
    win: me.win,
    score: rawScore === null ? null : resultPercentile(rawScore, me.win),
    raw: rawScore,
  }
}

// ── Team session games (06/12) ─────────────────────────────────────────────

/** A roster player as the session games are read: puuid, lane, and Riot IDs (« name#tag ») to match a custom game. */
export interface SessionRosterPlayer {
  puuid: string
  role: ScoreRole | null
  riotIds?: readonly string[]
}

/** One roster player's score in one game (a team session game, or a stored Flex game). */
export interface TeamGameScore {
  puuid: string
  matchId: string
  queueId: number
  win: boolean
  score: number | null
}

const riotIdKey = (name: unknown, tag: unknown): string | null =>
  typeof name === 'string' && name.trim() ? `${name.trim().toLowerCase()}#${typeof tag === 'string' ? tag.trim().toLowerCase() : ''}` : null

/**
 * The scores of the roster's players on the team's side of a team session game (team_session_games.match_json).
 * A participant is a roster player by puuid, else (a custom game read from the client keeps the app's puuid only when
 * it knew the Riot ID) by Riot ID « name#tag », else by name alone when only one roster player has it. The team's
 * side: `ourTeamId` when stored, else the side with the most roster players. Solo/Duo, remakes and unreadable bodies
 * give nothing; so does a custom game whose team side holds anyone but the roster's players, or fewer than
 * MVP_CUSTOM_MIN_ROSTER of them (DECISIONS 06/12).
 */
export function sessionGameScores(game: { matchJson: unknown; ourTeamId?: 100 | 200 | null }, roster: readonly SessionRosterPlayer[]): TeamGameScore[] {
  const info = (game.matchJson as { info?: any } | null)?.info
  if (!info || !Array.isArray(info.participants) || num(info.queueId) === SOLO_QUEUE_ID) return []
  const byPuuid = new Map(roster.map((r) => [r.puuid, r]))
  const byRiotId = new Map<string, SessionRosterPlayer>()
  const byName = new Map<string, SessionRosterPlayer | null>()
  for (const r of roster) {
    for (const id of r.riotIds ?? []) {
      const key = id.trim().toLowerCase()
      if (!key) continue
      byRiotId.set(key.includes('#') ? key : `${key}#`, r)
      const name = key.split('#')[0]
      byName.set(name, byName.has(name) && byName.get(name) !== r ? null : r)
    }
  }
  const matched: Array<{ participant: any; player: SessionRosterPlayer }> = []
  const taken = new Set<string>()
  for (const p of info.participants) {
    if (!p || typeof p !== 'object') continue
    const key = riotIdKey(p.riotIdGameName ?? p.summonerName, p.riotIdTagline)
    const player = (typeof p.puuid === 'string' ? byPuuid.get(p.puuid) : undefined)
      ?? (key ? byRiotId.get(key) ?? byName.get(key.split('#')[0]) ?? undefined : undefined)
    if (!player || taken.has(player.puuid) || typeof p.puuid !== 'string' || !p.puuid) continue
    taken.add(player.puuid)
    matched.push({ participant: p, player })
  }
  if (matched.length === 0) return []
  // Every roster player of the lobby takes their roster lane (custom game, or no position): the lobby is read with it.
  const lane: Record<ScoreRole, string> = { TOP: 'TOP', JUNGLE: 'JUNGLE', MID: 'MIDDLE', ADC: 'BOTTOM', SUPPORT: 'UTILITY' }
  const custom = num(info.queueId) === 0
  const byParticipant = new Map(matched.map((m) => [m.participant, m.player]))
  const body = {
    ...(game.matchJson as object),
    info: {
      ...info,
      participants: info.participants.map((p: any) => {
        const player = byParticipant.get(p)
        const own = toScoreRole(p?.teamPosition) ?? toScoreRole(p?.individualPosition)
        return player?.role && (custom || !own) ? { ...p, teamPosition: lane[player.role], individualPosition: lane[player.role] } : p
      }),
    },
  }
  let side = game.ourTeamId ?? null
  if (side !== 100 && side !== 200) {
    const blue = matched.filter((m) => num(m.participant.teamId) === 100).length
    side = blue >= matched.length - blue ? 100 : 200
  }
  // DECISIONS 06/12: a custom game counts only when the team's side is the roster's players alone, MVP_CUSTOM_MIN_ROSTER or more.
  const ourSide = info.participants.filter((p: any) => p && typeof p === 'object' && num(p.teamId) === side)
  const customCounts = ourSide.length >= MVP_CUSTOM_MIN_ROSTER && ourSide.every((p: any) => byParticipant.has(p))
  return matched.flatMap(({ participant, player }) => {
    if (num(participant.teamId) !== side) return []
    if (custom && !customCounts) return []
    const s = scoreGame(body, participant.puuid, 'any', player.role)
    return s ? [{ puuid: player.puuid, matchId: s.matchId, queueId: s.queueId, win: s.win, score: s.score }] : []
  })
}

/**
 * The MVP's games of a week (see the module doc): the team session games' scores, plus the stored Flex games played by
 * MVP_MIN_TOGETHER roster players on the same side and not already counted from a session. Solo/Duo never.
 */
export function mvpTeamGames<T extends TeamGameScore>(stored: readonly T[], session: readonly TeamGameScore[]): TeamGameScore[] {
  const fromSessions = new Set(session.map((g) => `${g.puuid}|${g.matchId}`))
  const flex = teamGamesOnly(stored.filter((g) => g.queueId === FLEX_QUEUE_ID && g.score !== null))
    .filter((g) => !fromSessions.has(`${g.puuid}|${g.matchId}`))
  return [...session.filter((g) => g.queueId !== SOLO_QUEUE_ID && g.score !== null), ...flex]
}

// ── Weekly rankings ────────────────────────────────────────────────────────

const byMemberId = (a: AwardRaceEntry, b: AwardRaceEntry) => (a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0)

/**
 * The team games among the roster's scored games: those at least `minTogether` different players of the roster
 * played on the same side. Same match and same result means the same side (a game has one winning team), so two
 * roster players who met on opposite sides in Solo/Duo never make a team game. `games` must hold the roster's
 * players only.
 */
export function teamGamesOnly<T extends { puuid: string; matchId: string; win: boolean }>(games: readonly T[], minTogether = MVP_MIN_TOGETHER): T[] {
  const side = new Map<string, Set<string>>()
  for (const g of games) {
    const key = `${g.matchId}|${g.win}`
    const players = side.get(key) ?? new Set<string>()
    players.add(g.puuid)
    side.set(key, players)
  }
  return games.filter((g) => (side.get(`${g.matchId}|${g.win}`)?.size ?? 0) >= minTogether)
}

/**
 * MVP ranking from the scores of the week's counted games: average (one
 * decimal) and games per player. Qualified players (MVP_MIN_GAMES) first, then
 * best average, then more games.
 */
export function mvpRace(scores: ReadonlyArray<{ memberId: string; score: number | null }>): AwardRaceEntry[] {
  const byMember = new Map<string, number[]>()
  for (const s of scores) {
    if (s.score === null || !Number.isFinite(s.score)) continue
    const list = byMember.get(s.memberId) ?? []
    list.push(s.score)
    byMember.set(s.memberId, list)
  }
  const race = [...byMember].map(([memberId, list]) => ({
    memberId,
    value: round1(list.reduce((a, b) => a + b, 0) / list.length),
    games: list.length,
  }))
  const qualified = (e: AwardRaceEntry) => (e.games >= MVP_MIN_GAMES ? 1 : 0)
  return race.sort((a, b) => qualified(b) - qualified(a) || b.value - a.value || b.games - a.games || byMemberId(a, b))
}

/** One rank reading on the ladder scale. `games`: wins + losses in the queue. */
export interface RankPoint {
  at: number
  ladder: number
  games: number
}

/**
 * LP won (negative: lost) and Solo/Duo games played over [weekStart, weekEnd)
 * from rank readings in any order; null without a reading in the week. See
 * the module doc for the baseline.
 */
export function grinderWeek(points: readonly RankPoint[], weekStart: number, weekEnd: number): { lp: number; games: number } | null {
  const sorted = [...points].sort((a, b) => a.at - b.at)
  const inWeek = sorted.filter((p) => p.at >= weekStart && p.at < weekEnd)
  if (inWeek.length === 0) return null
  const before = sorted.filter((p) => p.at < weekStart).pop()
  let base = before && weekStart - before.at <= BASELINE_MAX_AGE_MS ? before : inWeek[0]
  let prev = base
  for (const p of inWeek) {
    if (p.games < prev.games) base = p
    prev = p
  }
  const last = inWeek[inWeek.length - 1]
  return { lp: last.ladder - base.ladder, games: Math.max(0, last.games - base.games) }
}

/** Grinder ranking: most LP first, then more games. Players who neither played
 *  nor moved are left out. */
export function grinderRace(entries: ReadonlyArray<{ memberId: string; lp: number; games: number }>): AwardRaceEntry[] {
  return entries
    .filter((e) => e.games > 0 || e.lp !== 0)
    .map((e) => ({ memberId: e.memberId, value: e.lp, games: e.games }))
    .sort((a, b) => b.value - a.value || b.games - a.games || byMemberId(a, b))
}

/**
 * Addicted ranking (30/11): most games played (every queue, remakes left out) first, then more Solo/Duo and Flex
 * games, then member id. `value` = games played, `games` = the ranked ones among them. Players with none are left out.
 */
export function addictedRace(entries: ReadonlyArray<{ memberId: string; played: number; ranked: number }>): AwardRaceEntry[] {
  return entries
    .filter((e) => e.played > 0)
    .map((e) => ({ memberId: e.memberId, value: e.played, games: e.ranked }))
    .sort((a, b) => b.value - a.value || b.games - a.games || byMemberId(a, b))
}

/** The winner of a ranking, if they qualify. */
export function raceLeader(kind: AwardKind, race: readonly AwardRaceEntry[]): AwardRaceEntry | null {
  const top = race[0]
  if (!top) return null
  const qualifies = kind === 'mvp' ? top.games >= MVP_MIN_GAMES
    : kind === 'grinder' ? top.value >= GRINDER_MIN_LP
      : top.value >= ADDICTED_MIN_GAMES
  return qualifies ? top : null
}

/** 05/12: one row of an award's ranking as the card shows it: how far from the holder, and whether it could have won. */
export interface AwardRaceRow extends AwardRaceEntry {
  /** The holder's row. */
  holder: boolean
  /** The holder's value minus this one (0 for the holder), one decimal. */
  gap: number
  /** Meets the award's minimum (MVP: 3 team games · Grinder: +1 LP · Addicted: 5 games). */
  qualified: boolean
}

/** The ranking of a holder's week, best first, the holder first even when the stored order differs. */
export function awardRaceRows(holder: Pick<AwardHolder, 'kind' | 'memberId' | 'value' | 'race'>): AwardRaceRow[] {
  const qualifies = (e: AwardRaceEntry) => holder.kind === 'mvp' ? e.games >= MVP_MIN_GAMES
    : holder.kind === 'grinder' ? e.value >= GRINDER_MIN_LP : e.value >= ADDICTED_MIN_GAMES
  const rows = (holder.race ?? []).map((e) => ({
    ...e, holder: e.memberId === holder.memberId, gap: Math.round((holder.value - e.value) * 10) / 10, qualified: qualifies(e),
  }))
  if (!rows.some((r) => r.holder)) return rows
  return [...rows.filter((r) => r.holder), ...rows.filter((r) => !r.holder)]
}

// ── History, holders, streaks ──────────────────────────────────────────────

/** The result of one award for one completed week (stored, or computed while
 *  the week is in its grace period). memberId / puuid null: nobody qualified. */
export interface WeekResult {
  kind: AwardKind
  weekKey: string
  memberId: string | null
  puuid: string | null
  value: number | null
  games: number | null
  /** 05/12: the week's ranking (stored with the result), shown with the holder. */
  race?: readonly AwardRaceEntry[]
}

export interface RosterRef {
  id: string
  puuid: string | null
}

/** A week's result from its ranking. */
export function weekResultOf(kind: AwardKind, weekKey: string, race: readonly AwardRaceEntry[], roster: readonly RosterRef[]): WeekResult {
  const leader = raceLeader(kind, race)
  return {
    kind,
    weekKey,
    memberId: leader?.memberId ?? null,
    puuid: leader ? roster.find((m) => m.id === leader.memberId)?.puuid ?? null : null,
    value: leader?.value ?? null,
    games: leader?.games ?? null,
    race: [...race],
  }
}

/** The roster member who won `result`: the same member, else the same player
 *  (PUUID) added back under a new member id; null if they left the roster. */
export function resolveWinner(result: Pick<WeekResult, 'memberId' | 'puuid'>, roster: readonly RosterRef[]): string | null {
  if (result.memberId && roster.some((m) => m.id === result.memberId)) return result.memberId
  if (result.puuid) return roster.find((m) => m.puuid === result.puuid)?.id ?? null
  return null
}

/** Consecutive weeks of `kind` won by `memberId`, ending with `weekKey`. */
export function streakEnding(results: readonly WeekResult[], kind: AwardKind, memberId: string, weekKey: string, roster: readonly RosterRef[]): number {
  const byWeek = new Map<string, WeekResult>()
  for (const r of results) if (r.kind === kind && !byWeek.has(r.weekKey)) byWeek.set(r.weekKey, r)
  let streak = 0
  for (let key = weekKey; ; key = shiftWeekKey(key, -1)) {
    const r = byWeek.get(key)
    if (!r || resolveWinner(r, roster) !== memberId) return streak
    streak++
  }
}

export type AwardTotals = Record<AwardKind, number>

/** Completed weeks won per roster member (zeros included). */
export function awardTotals(results: readonly WeekResult[], roster: readonly RosterRef[]): Record<string, AwardTotals> {
  const totals: Record<string, AwardTotals> = {}
  for (const m of roster) totals[m.id] = { mvp: 0, grinder: 0, addicted: 0 }
  const seen = new Set<string>()
  for (const r of results) {
    const key = `${r.kind}|${r.weekKey}`
    if (seen.has(key)) continue
    seen.add(key)
    const winner = resolveWinner(r, roster)
    if (winner) totals[winner][r.kind]++
  }
  return totals
}

/** The combo of a set of awards held at once. */
export function comboOf(kinds: readonly AwardKind[]): AwardCombo | null {
  const has = (k: AwardKind) => kinds.includes(k)
  if (has('mvp') && has('grinder') && has('addicted')) return 'all'
  if (has('mvp') && has('grinder')) return 'mvp+grinder'
  if (has('mvp') && has('addicted')) return 'mvp+addicted'
  if (has('grinder') && has('addicted')) return 'grinder+addicted'
  return null
}

/** Each roster member's awards held now, their combo, and their active streaks per award (from the holders). */
export function awardSetsAndStreaks(holders: readonly AwardHolder[], roster: readonly RosterRef[]): { sets: Record<string, AwardSet>; streaks: Record<string, AwardStreaks> } {
  const sets: Record<string, AwardSet> = {}
  const streaks: Record<string, AwardStreaks> = {}
  for (const m of roster) {
    const held = AWARD_KINDS.filter((k) => holders.some((h) => h.kind === k && h.memberId === m.id))
    sets[m.id] = { kinds: held, combo: comboOf(held) }
    const byKind = { mvp: 0, grinder: 0, addicted: 0 } as Record<AwardKind, number>
    for (const h of holders) if (h.memberId === m.id) byKind[h.kind] = h.streak
    // Longest first; equal streaks: the AWARD_KINDS order (MVP, Grinder, Addicted).
    const best = AWARD_KINDS.reduce<{ kind: AwardKind; weeks: number } | null>((acc, k) => (byKind[k] > (acc?.weeks ?? 0) ? { kind: k, weeks: byKind[k] } : acc), null)
    streaks[m.id] = { byKind, longest: best }
  }
  return { sets, streaks }
}

/**
 * What the roster cards show (see the module doc). `history`: results of
 * completed weeks (later weeks are ignored); `race`: the current week's
 * rankings.
 */
export function buildWeeklyAwards(input: {
  now: number
  roster: readonly RosterRef[]
  history: readonly WeekResult[]
  /** `addicted` may be absent (older callers): no Addicted race this week. */
  race: Omit<Record<AwardKind, readonly AwardRaceEntry[]>, 'addicted'> & { addicted?: readonly AwardRaceEntry[] }
}): WeeklyAwards {
  const { now, roster } = input
  const currentKey = weekKeyOf(now)
  const lastKey = shiftWeekKey(currentKey, -1)
  const onRoster = new Set(roster.map((m) => m.id))
  const history = input.history.filter((r) => r.weekKey < currentKey)
  const race: Record<AwardKind, AwardRaceEntry[]> = {
    mvp: input.race.mvp.filter((e) => onRoster.has(e.memberId)),
    grinder: input.race.grinder.filter((e) => onRoster.has(e.memberId)),
    addicted: (input.race.addicted ?? []).filter((e) => onRoster.has(e.memberId)),
  }
  // A stored ranking names the players this PC did not know as `p:<puuid>`: matched to today's roster by puuid.
  const onRosterRace = (list: readonly AwardRaceEntry[] | undefined): AwardRaceEntry[] => (list ?? []).flatMap((e) => {
    const id = e.memberId.startsWith('p:') ? roster.find((m) => m.puuid === e.memberId.slice(2))?.id : e.memberId
    return id && onRoster.has(id) ? [{ ...e, memberId: id }] : []
  })
  const holders: AwardHolder[] = []
  for (const kind of AWARD_KINDS) {
    // 05/12 (user: « ne met pas à jour uniquement à la clôture, il faut la mettre à jour en temps réel »): the current
    // week's qualified leader holds the frame as soon as there is one; last week's winner only until then (a Monday
    // without 3 team games yet keeps last week's MVP). The weekly announcement is the Discord bot's job.
    const leader = raceLeader(kind, race[kind])
    if (leader) {
      holders.push({
        kind,
        memberId: leader.memberId,
        weekStart: weekStartFromKey(currentKey).toISOString(),
        live: true,
        value: leader.value,
        games: leader.games,
        streak: 1 + streakEnding(history, kind, leader.memberId, lastKey, roster),
        race: race[kind],
      })
      continue
    }
    const last = history.find((r) => r.kind === kind && r.weekKey === lastKey)
    const winner = last ? resolveWinner(last, roster) : null
    if (last && winner) {
      holders.push({
        kind,
        memberId: winner,
        weekStart: weekStartFromKey(lastKey).toISOString(),
        live: false,
        value: last.value ?? 0,
        games: last.games ?? 0,
        streak: streakEnding(history, kind, winner, lastKey, roster),
        race: onRosterRace(last.race),
      })
    }
  }
  return { holders, totals: awardTotals(history, roster), ...awardSetsAndStreaks(holders, roster), race, computedAt: new Date(now).toISOString() }
}

// ── Stored weeks: the roster they were computed with (04/12) ───────────────
// DECISIONS 04/12 (docs/notes/RAPPORT_CADRES_HEBDO_04-12.md): a week frozen with the roster of the day stayed frozen
// when the roster changed (the MVP of the week of 23/11 went to a different player on each PC). Each stored week now
// records the roster it was computed with, and where it comes from: computed here, or the group's shared result.

/** A roster's fingerprint: its players' puuids, once each, sorted. */
export function rosterKey(puuids: readonly string[]): string {
  return [...new Set(puuids.filter(Boolean))].sort().join(',')
}

export interface StoredRace {
  race: AwardRaceEntry[]
  /** rosterKey of the roster the week was computed with; null: stored before 04/12 (unknown). */
  roster: string | null
  /** local: computed on this PC · shared: the group's result (group_weekly_awards), the same on every PC. */
  source: 'local' | 'shared'
}

export function encodeStoredRace(r: StoredRace): string {
  return JSON.stringify({ v: 2, race: r.race, roster: r.roster, source: r.source })
}

/** TeamWeeklyAward.raceJson read back: the 04/12 object, or the older bare ranking (roster unknown). */
export function decodeStoredRace(raw: string | null | undefined): StoredRace {
  let v: unknown = null
  try { v = raw ? JSON.parse(raw) : null } catch { /* unreadable: an empty ranking */ }
  const entries = (list: unknown): AwardRaceEntry[] => (Array.isArray(list) ? list : [])
    .filter((e): e is AwardRaceEntry => !!e && typeof e === 'object' && typeof (e as AwardRaceEntry).memberId === 'string'
      && typeof (e as AwardRaceEntry).value === 'number' && typeof (e as AwardRaceEntry).games === 'number')
  if (Array.isArray(v)) return { race: entries(v), roster: null, source: 'local' }
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return {
    race: entries(o.race),
    roster: typeof o.roster === 'string' ? o.roster : null,
    source: o.source === 'shared' ? 'shared' : 'local',
  }
}

/**
 * A stored week is kept as it is when it is the group's shared result (final, the same everywhere), when today's
 * roster is not known (a group team offline: nothing to compare with), or when it was computed with today's roster.
 * Otherwise (another roster, or stored before 04/12) it is computed again, as far back as BACKFILL_WEEKS.
 */
export function storedWeekCurrent(stored: Pick<StoredRace, 'roster' | 'source'>, currentRoster: string | null): boolean {
  if (stored.source === 'shared' || currentRoster === null) return true
  return stored.roster === currentRoster
}
