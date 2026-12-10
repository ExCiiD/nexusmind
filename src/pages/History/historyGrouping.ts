/**
 * The History's groups (03/12, the user: « les sessions d'équipe ET les sessions solo », after the bug of a team session
 * cut in two « Session du … · auto » groups at midnight). Pure, tested (tests/unit/historyGroups.test.ts).
 *  1. a game of one of my groups' team sessions (team_session_games, by match id) goes under THAT team session, even
 *     when it is in a solo session too: a game shows once, and the solo session says how many of its games went there;
 *  2. else a game of a real solo session stays in it (its sheet, its delete);
 *  3. the others (no session, or the off-session container) are grouped by time, not by calendar day: a new « auto »
 *     session starts after a break of more than 3 h between two games. An evening past midnight stays one session, two
 *     evenings of the same day are two.
 */

export const AUTO_SESSION_BREAK_MS = 3 * 3_600_000

export interface GroupGame {
  gameId: string | null
  matchId: string
  gameEndAt: string
  /** Seconds. */
  duration: number
}

export interface GroupSession {
  id: string
  date: string
  games: Array<{ id: string }>
}

/** A team session of my groups, as the History heads its group. */
export interface TeamSessionRef {
  sessionId: string
  /** The group the session belongs to (its name on the header). */
  groupId?: string
  calendarEventId: string | null
  eventDeleted?: boolean
  title: string
  opponent: string | null
  startsAt: string
  kind: string
  /** 10/12: an unplanned team session (made from solo games played together): it may go back to solo. */
  unplanned?: boolean
  createdBy?: string | null
}

/** « Équipe », « Solo » (started by hand) or « auto » (games outside any session, grouped by time). */
export type HistoryGroupKind = 'team' | 'solo' | 'auto'

export interface HistoryGroupOf<G extends GroupGame, S extends GroupSession> {
  key: string
  kind: HistoryGroupKind
  /** The real session (summary, sheet, delete); for an auto group, the off-session container when all its games are in the same one. */
  session: S | null
  /** The team session the games were played in. */
  team: TeamSessionRef | null
  /** Local day of the group (YYYY-MM-DD): the session's, the team session's, or the auto group's first game. */
  day: string
  /** Kept for the headers: true for every group not started by hand. */
  auto: boolean
  /** Newest first, as the list. */
  games: G[]
  /** A solo session: its games shown under a team session instead, by team session. */
  inTeam: Array<{ team: TeamSessionRef; count: number }>
}

export const localDayKey = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const endMs = (g: GroupGame) => Date.parse(g.gameEndAt)
const startMs = (g: GroupGame) => endMs(g) - Math.max(0, g.duration || 0) * 1000

/**
 * `isAuto(s)`: the off-session container (its games are grouped by time like the games of no session).
 * `teamOf`: match id → the team session it was played in (my groups only).
 */
export function groupHistory<G extends GroupGame, S extends GroupSession>(
  games: readonly G[],
  sessions: readonly S[],
  isAuto: (s: S) => boolean,
  teamOf: ReadonlyMap<string, TeamSessionRef> = new Map(),
  breakMs = AUTO_SESSION_BREAK_MS,
): Array<HistoryGroupOf<G, S>> {
  const sessionOfGame = new Map<string, S>()
  for (const s of sessions) for (const g of s.games) sessionOfGame.set(g.id, s)
  const groups = new Map<string, HistoryGroupOf<G, S>>()
  /** When each group's latest game ended (a solo session whose games all went to a team session keeps theirs). */
  const latest = new Map<string, number>()
  const touch = (key: string, g: G) => latest.set(key, Math.max(latest.get(key) ?? -Infinity, endMs(g)))
  const soloGroup = (s: S) => {
    const key = `s:${s.id}`
    let grp = groups.get(key)
    if (!grp) { grp = { key, kind: 'solo', session: s, team: null, day: localDayKey(s.date), auto: false, games: [], inTeam: [] }; groups.set(key, grp) }
    return grp
  }
  const loose: Array<{ g: G; container: S | null }> = []

  for (const g of games) {
    const s = g.gameId ? sessionOfGame.get(g.gameId) ?? null : null
    const solo = s && !isAuto(s) ? s : null
    const team = teamOf.get(g.matchId)
    if (team) {
      const key = `t:${team.sessionId}`
      let grp = groups.get(key)
      if (!grp) { grp = { key, kind: 'team', session: null, team, day: localDayKey(team.startsAt), auto: false, games: [], inTeam: [] }; groups.set(key, grp) }
      grp.games.push(g)
      touch(key, g)
      if (solo) {
        // The solo session keeps its header and says where the game went.
        const sg = soloGroup(solo)
        const hit = sg.inTeam.find((x) => x.team.sessionId === team.sessionId)
        if (hit) hit.count++; else sg.inTeam.push({ team, count: 1 })
        touch(sg.key, g)
      }
      continue
    }
    if (solo) {
      soloGroup(solo).games.push(g)
      touch(`s:${solo.id}`, g)
      continue
    }
    loose.push({ g, container: s })
  }

  // Oldest first to cut at the breaks; each auto group keeps the list's order (newest first).
  const chrono = [...loose].sort((a, b) => endMs(a.g) - endMs(b.g))
  let run: typeof chrono = []
  const flush = () => {
    if (run.length === 0) return
    const first = run[0].g
    const containers = new Set(run.map((x) => x.container?.id ?? null))
    const only = containers.size === 1 ? run[0].container : null
    const key = `a:${first.gameEndAt}`
    const list = run.map((x) => x.g).sort((a, b) => endMs(b) - endMs(a))
    groups.set(key, { key, kind: 'auto', session: only, team: null, day: localDayKey(first.gameEndAt), auto: true, games: list, inTeam: [] })
    latest.set(key, endMs(list[0]))
    run = []
  }
  for (const x of chrono) {
    const prev = run[run.length - 1]
    if (prev && startMs(x.g) - endMs(prev.g) > breakMs) flush()
    run.push(x)
  }
  flush()

  // Newest first, by each group's latest game.
  return [...groups.values()].sort((a, b) => (latest.get(b.key) ?? 0) - (latest.get(a.key) ?? 0))
}

/** The « Tout / Solo / Équipe » filter: Solo holds the sessions started by hand and the auto ones. */
export type HistoryKindFilter = 'all' | 'solo' | 'team'
export const filterGroupsByKind = <T extends { kind: HistoryGroupKind }>(groups: readonly T[], f: HistoryKindFilter): T[] =>
  f === 'all' ? [...groups] : groups.filter((g) => (f === 'team' ? g.kind === 'team' : g.kind !== 'team'))
