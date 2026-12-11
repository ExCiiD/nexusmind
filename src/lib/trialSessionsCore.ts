/**
 * Essais › a trial player's team sessions (DECISIONS 03/12): each session where the player played, with the games,
 * champions and W/L, linking to their individual sheet of that session (/team-session/:event/player/:memberId).
 * The session details are built with the Stats collectives matcher (lib/memberMatch: verified puuid, linked accounts,
 * Riot ID), which writes each of our players under one key: a member's user id, a guest's `guest:<id>`, or (desktop,
 * a player the roster does not know) the in-game name. The trial player's lines are found by those keys; the name is
 * only a fallback, used when no key matched in that session. Cut by the trial's period when it has one.
 */
import type { HistoryGame, TeamSessionHistoryDetail } from './teamSessionHistory'
import { buildWholeSession } from './teamSessionHistoryCore'

/** The trial player's key in the combined sheet (each session may know them under another key). */
export const TRIAL_PLAYER_KEY = 'trial-player'

/**
 * « Fiche générale »: the trial's sessions as ONE session for the player sheet — the games the player played, oldest
 * first, numbered 1…N, the player's lines under TRIAL_PLAYER_KEY, and the whole-session block built by the session
 * history's own builder (buildWholeSession), so the sheet averages exactly as a session sheet does.
 */
export function combinedTrialDetail(details: readonly TeamSessionHistoryDetail[], rows: readonly TrialSessionRow[]): Pick<TeamSessionHistoryDetail, 'games' | 'whole'> & { sessionOfGame: Record<string, { calendarEventId: string; index: number }> } {
  const byId = new Map(details.map((d) => [d.header.sessionId, d]))
  const games: HistoryGame[] = []
  const sessionOfGame: Record<string, { calendarEventId: string; index: number }> = {}
  for (const r of [...rows].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
    const d = byId.get(r.sessionId)
    if (!d) continue
    for (const g of d.games) {
      if (!g.players.some((p) => p.memberId === r.memberId)) continue
      const key = (p: { memberId: string }) => (p.memberId === r.memberId ? TRIAL_PLAYER_KEY : p.memberId)
      games.push({
        ...g, index: games.length + 1,
        players: g.players.map((p) => ({ ...p, memberId: key(p) })),
        duels: (g.duels ?? []).map((x) => ({ ...x, our: x.our ? { ...x.our, memberId: key(x.our) } : x.our })),
      })
      sessionOfGame[g.gameId] = { calendarEventId: r.calendarEventId, index: g.index }
    }
  }
  return { games, whole: buildWholeSession(games), sessionOfGame }
}

export interface TrialIdentity {
  /** The member's user id (a member on trial), else null. */
  userId: string | null
  guestId: string | null
  /** In-game names: the guest's game name, the file's Riot ID or display name (before any « #tag »). */
  names: string[]
}

export interface TrialSessionRow {
  sessionId: string
  /** '' for a session with no slot (unplanned team session): link with playerSheetHref, never by hand. */
  calendarEventId: string
  eventDeleted?: boolean
  startsAt: string
  kind: TeamSessionHistoryDetail['header']['kind']
  title: string
  opponent: string | null
  /** The key of the player's sheet in that session. */
  memberId: string
  games: number
  wins: number
  losses: number
  /** Champions played, in the order of the games, each once. */
  champions: string[]
}

const fold = (s: string | null | undefined) => (s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/#.*$/, '')

/** The trial's period as a window (ms, end exclusive): its first day 00:00 to the day after its last; null when unset. */
export function trialWindow(periodStart: string | null | undefined, periodEnd: string | null | undefined): { from: number; to: number } | null {
  if (!periodStart && !periodEnd) return null
  const at = (key: string, plusDays = 0) => { const [y, m, d] = key.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d + plusDays).getTime() }
  return { from: periodStart ? at(periodStart) : -Infinity, to: periodEnd ? at(periodEnd, 1) : Infinity }
}

export function trialIdentity(c: { userId: string | null; guestId: string | null; displayName: string; guest?: { gameName?: string | null } | null }): TrialIdentity {
  const names = [c.guest?.gameName, c.displayName].map(fold).filter((n) => n.length > 0)
  return { userId: c.userId, guestId: c.guestId, names: [...new Set(names)] }
}

/** The trial player's sessions, newest first, inside the window (when given). */
export function trialSessions(details: readonly TeamSessionHistoryDetail[], who: TrialIdentity, window: { from: number; to: number } | null): TrialSessionRow[] {
  const keys = new Set([who.userId, who.guestId ? `guest:${who.guestId}` : null].filter((k): k is string => !!k))
  const names = new Set(who.names)
  const out: TrialSessionRow[] = []
  for (const d of details) {
    const at = Date.parse(d.header.startsAt)
    if (window && !(at >= window.from && at < window.to)) continue
    const lines = d.games.flatMap((g) => g.players.map((p) => ({ g, p })))
    let mine = lines.filter(({ p }) => keys.has(p.memberId))
    if (mine.length === 0) mine = lines.filter(({ p }) => names.has(fold(p.memberId)) || names.has(fold(p.displayName)))
    if (mine.length === 0) continue
    const champions: string[] = []
    let wins = 0, losses = 0
    const games = new Set<string>()
    for (const { g, p } of mine) {
      if (games.has(g.gameId)) continue
      games.add(g.gameId)
      if (g.win === true) wins++
      else if (g.win === false) losses++
      for (const c of p.byChampion ?? []) if (!champions.includes(c.championKey)) champions.push(c.championKey)
    }
    out.push({
      sessionId: d.header.sessionId, calendarEventId: d.header.calendarEventId, eventDeleted: d.header.eventDeleted, startsAt: d.header.startsAt, kind: d.header.kind,
      title: d.header.title, opponent: d.header.opponent, memberId: mine[0].p.memberId, games: games.size, wins, losses, champions,
    })
  }
  return out.sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
}
