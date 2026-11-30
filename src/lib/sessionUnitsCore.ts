/**
 * Sessions as the player sees them (30/11/2026, docs/DECISIONS.md « Historique : parties et sessions fusionnées »).
 * Games played the same day that belong to no session form a session of their own (« Session du 29/11 · auto »), and
 * that session counts as a full session everywhere: the session counts, the review rate, Mon plan, the Dashboard and
 * the weekly streaks. This is the one helper every counter uses.
 *
 * Derived, never stored: a Session row per day would be created by each device of the player and synced twice
 * (Session has no natural key), so the same day would count twice. A day key is the same everywhere.
 *
 * The rule, the same as the History (src/pages/History/HistoryPage.tsx groupBySession):
 *  - a game in a real session belongs to that session (a session Ascend started by itself included: it is already a
 *    session, never counted twice);
 *  - a game in the off-session container (objectiveId '__review_only__', electron/main/offSessionGames.ts) or with no
 *    session belongs to the day session of its local day;
 *  - the container itself is never a session. A real session with no game still counts (as before).
 */

export const OFF_SESSION_OBJECTIVE_ID = '__review_only__'

export interface UnitSession {
  id: string
  objectiveId: string | null
  /** Session start (ISO or ms). */
  date: string | number | Date
  status: string
}

export interface UnitGame {
  id: string
  sessionId: string | null
  gameEndAt: string | number | Date
  /** A complete review (reviewProgress: an action on the game or a written review). */
  reviewed: boolean
}

export interface SessionUnit {
  /** 's:<sessionId>' or 'd:<YYYY-MM-DD>' (the History's group keys). */
  key: string
  kind: 'session' | 'day'
  sessionId: string | null
  /** Local day: of the session's start, or of the day's games. */
  day: string
  /** A day session counts as completed. A real one keeps its status. */
  status: string
  games: UnitGame[]
}

export const isOffSessionContainer = (s: { objectiveId: string | null } | null | undefined): boolean =>
  s?.objectiveId === OFF_SESSION_OBJECTIVE_ID

/** "YYYY-MM-DD" of an instant in the viewer's zone (`tzOffsetMin` as Date#getTimezoneOffset). */
export function localDay(at: string | number | Date, tzOffsetMin = 0): string {
  return new Date(new Date(at).getTime() - tzOffsetMin * 60_000).toISOString().slice(0, 10)
}

const ms = (v: string | number | Date) => new Date(v).getTime()

export function buildSessionUnits(sessions: readonly UnitSession[], games: readonly UnitGame[], tzOffsetMin = 0): SessionUnit[] {
  const real = new Map(sessions.filter((s) => !isOffSessionContainer(s)).map((s) => [s.id, s]))
  const units = new Map<string, SessionUnit>()
  for (const s of real.values()) {
    units.set(`s:${s.id}`, { key: `s:${s.id}`, kind: 'session', sessionId: s.id, day: localDay(s.date, tzOffsetMin), status: s.status, games: [] })
  }
  for (const g of games) {
    const s = g.sessionId ? real.get(g.sessionId) : undefined
    const key = s ? `s:${s.id}` : `d:${localDay(g.gameEndAt, tzOffsetMin)}`
    let u = units.get(key)
    if (!u) {
      u = { key, kind: 'day', sessionId: null, day: key.slice(2), status: 'completed', games: [] }
      units.set(key, u)
    }
    u.games.push(g)
  }
  for (const u of units.values()) u.games.sort((a, b) => ms(a.gameEndAt) - ms(b.gameEndAt))
  // Newest first: by the last game, else by the session's day.
  const at = (u: SessionUnit) => (u.games.length ? ms(u.games[u.games.length - 1].gameEndAt) : Date.parse(`${u.day}T12:00:00Z`))
  return [...units.values()].sort((a, b) => at(b) - at(a))
}

export interface SessionUnitSummary {
  /** Every session: real ones (any status) and day sessions. */
  sessions: number
  /** Completed real sessions and day sessions (the badge and Profile count). */
  completed: number
  /** Of which day sessions. */
  daySessions: number
  /** Games in those sessions, and the share with a complete review (null without games). */
  games: number
  reviewed: number
  reviewRate: number | null
  /** Sessions this week (Monday, local). */
  thisWeek: number
  /** Weeks in a row with at least one session, up to this week (this week counts once it has one). */
  weeksInARow: number
}

function monday(t: number, tzOffsetMin: number): string {
  const d = new Date(t - tzOffsetMin * 60_000)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}
const weekBefore = (key: string) => {
  const d = new Date(`${key}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 7)
  return d.toISOString().slice(0, 10)
}

export function summarizeSessionUnits(units: readonly SessionUnit[], opts: { now?: number; tzOffsetMin?: number } = {}): SessionUnitSummary {
  const now = opts.now ?? Date.now()
  const tz = opts.tzOffsetMin ?? 0
  const games = units.flatMap((u) => u.games)
  const reviewed = games.filter((g) => g.reviewed).length
  const weeks = new Map<string, number>()
  for (const u of units) {
    // A day key is local already: its Monday is computed at noon UTC of that day, in UTC.
    const k = u.kind === 'day' ? monday(Date.parse(`${u.day}T12:00:00Z`), 0) : monday(u.games.length ? ms(u.games[0].gameEndAt) : Date.parse(`${u.day}T12:00:00Z`), u.games.length ? tz : 0)
    weeks.set(k, (weeks.get(k) ?? 0) + 1)
  }
  const current = monday(now, tz)
  const thisWeek = weeks.get(current) ?? 0
  let key = thisWeek > 0 ? current : weekBefore(current)
  let weeksInARow = 0
  while ((weeks.get(key) ?? 0) > 0) { weeksInARow++; key = weekBefore(key) }
  return {
    sessions: units.length,
    completed: units.filter((u) => u.kind === 'day' || u.status === 'completed').length,
    daySessions: units.filter((u) => u.kind === 'day').length,
    games: games.length,
    reviewed,
    reviewRate: games.length ? Math.round((reviewed / games.length) * 1000) / 1000 : null,
    thisWeek,
    weeksInARow,
  }
}
