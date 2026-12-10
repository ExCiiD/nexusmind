/**
 * Sessions d'équipe non planifiées (user request of 10/12/2026, docs/DECISIONS.md). Pure rules, shared by the main
 * process (the teammates question, the switch) and the screens (the Historique edit), tested in
 * tests/unit/unplannedTeamSessionCore.test.ts.
 *
 *  - A solo / automatic session becomes a team session of one of the player's groups: Supabase team_sessions with
 *    `unplanned = true` (migration 20261210170000), the session's games as team_session_games. From then on it is
 *    listed, fetched and synced like any team session. Switching back deletes that team session (its creator or the
 *    group's staff only, checked again by the server).
 *  - During an automatic session, when at least 2 members of one of the player's groups played ON THE PLAYER'S SIDE of
 *    a game (3 players of the team in all), the player is asked once per session: « Vous jouez avec x coéquipiers de
 *    votre équipe, est-ce une session d'équipe non planifiée ? ».
 */

/** Teammates of the group (the player not counted) needed on the player's side: 3 players of the team in all. */
export const UNPLANNED_MIN_TEAMMATES = 2

export type UnplannedKind = 'flex' | 'scrim'
export type TeamPromptAnswer = 'yes' | 'no'

interface ParticipantLite { puuid?: string | null; teamId?: number | null }
interface MatchLite { info?: { participants?: ParticipantLite[] | null } | null }

/**
 * The members of a group on the player's side of one game, the player not counted. `selfPuuids`: the player's own
 * accounts; `groupPuuids`: the group's verified puuids (linked accounts included, the player's own too: they are
 * dropped here). One person with two accounts in the group list counts once only if the caller maps both to the same
 * person, so pass `personOf` when known.
 */
export function teammatesOnMySide(
  match: MatchLite | null | undefined,
  selfPuuids: readonly string[],
  groupPuuids: readonly string[],
  personOf?: (puuid: string) => string,
): { count: number; teamId: 100 | 200 | null; puuids: string[] } {
  const participants = match?.info?.participants ?? []
  const own = new Set(selfPuuids.filter(Boolean))
  const me = participants.find((p) => !!p.puuid && own.has(p.puuid))
  const teamId = me?.teamId === 100 || me?.teamId === 200 ? me.teamId : null
  if (!me || teamId == null) return { count: 0, teamId: null, puuids: [] }
  const group = new Set(groupPuuids.filter(Boolean))
  const people = new Set<string>()
  const puuids: string[] = []
  for (const p of participants) {
    if (!p.puuid || p.teamId !== teamId || own.has(p.puuid) || !group.has(p.puuid)) continue
    const person = personOf ? personOf(p.puuid) : p.puuid
    if (people.has(person)) continue
    people.add(person)
    puuids.push(p.puuid)
  }
  return { count: people.size, teamId, puuids }
}

/** The group with the most teammates on my side (ties: the first given), or null below the threshold. */
export function bestGroup<G extends { groupId: string; count: number }>(perGroup: readonly G[], min = UNPLANNED_MIN_TEAMMATES): G | null {
  let best: G | null = null
  for (const g of perGroup) if (g.count >= min && (!best || g.count > best.count)) best = g
  return best
}

export interface PromptSessionState {
  autoStarted: boolean
  status: string
  teamSessionId: string | null
  teamPromptAnswer: string | null
}

/** Ask the teammates question? Only in an automatic session still running, never twice, never once linked. */
export function shouldAskTeamPrompt(session: PromptSessionState | null | undefined, teammates: number, min = UNPLANNED_MIN_TEAMMATES): boolean {
  if (!session || !session.autoStarted || session.status !== 'active') return false
  if (session.teamSessionId || session.teamPromptAnswer) return false
  return teammates >= min
}

/** The team session's kind: flex when every game is a flex game, else scrim (customs, mixed). */
export function unplannedKind(queueTypes: readonly string[]): UnplannedKind {
  return queueTypes.length > 0 && queueTypes.every((q) => q === 'flex') ? 'flex' : 'scrim'
}

/** Riot / client match ids the server accepts (a provisional live_… id is not a game yet). */
export const isSwitchableMatchId = (id: string | null | undefined): id is string =>
  typeof id === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(id) && !id.startsWith('live_')

export interface SwitchGame { matchId: string; queueType: string; gameEndAt: string | Date; duration: number }

/** Cyber US2: the server refuses a team session starting more than 14 days back (20261210170000). */
export const UNPLANNED_MAX_AGE_DAYS = 14

/** The session's games are recent enough to become a team session (a minute of margin under the server's limit). Pure. */
export function withinUnplannedWindow(games: ReadonlyArray<{ gameEndAt: string | Date; duration?: number | null }>, now = Date.now()): boolean {
  const starts = games.map((g) => new Date(g.gameEndAt).getTime() - Math.max(0, g.duration || 0) * 1000).filter(Number.isFinite)
  return starts.length > 0 && Math.min(...starts) > now - UNPLANNED_MAX_AGE_DAYS * 86_400_000 + 60_000
}

/** A missing function: PostgREST PGRST202 ("could not find the function"), Postgres 42883. */
const MISSING_FUNCTION = /PGRST202|42883|could not find the function|function [^ ]+ does not exist/i

/** Why the server refused to create one (TOO_MANY_SESSIONS: 20 a day; BAD_TIME: more than 14 days back; the migration not applied yet). Pure. */
export function createErrorReason(message: string | null | undefined): 'too-many' | 'too-old' | 'not-available' | 'error' {
  if (/TOO_MANY_SESSIONS/.test(message ?? '')) return 'too-many'
  if (/BAD_TIME/.test(message ?? '')) return 'too-old'
  if (MISSING_FUNCTION.test(message ?? '')) return 'not-available'
  return 'error'
}

/**
 * Audit I-10.2: the server has create_unplanned_team_session (migration 20261210170000) or not. The probe calls it with
 * no group: refused (FORBIDDEN) before anything is written when it exists, PGRST202 when not; a network failure tells
 * nothing ('unknown'). Pure.
 */
export type UnplannedServerState = 'ready' | 'missing' | 'unknown'
export function unplannedServerState(error: { message?: string; code?: string } | null | undefined): UnplannedServerState {
  if (!error) return 'ready'
  const m = `${error.code ?? ''} ${error.message ?? ''}`
  if (MISSING_FUNCTION.test(m)) return 'missing'
  if (/FORBIDDEN|42501|BAD_|NO_GAMES|22023/.test(m)) return 'ready'
  return 'unknown'
}

export interface SwitchToTeamPlan {
  kind: UnplannedKind
  matchIds: string[]
  /** The first game's start (end minus its length). */
  startedAt: string
  /** The last game's end. */
  endedAt: string
}

/** What the server is asked to create from a local session's games; null when it has no game to send. Pure. */
export function planSwitchToTeam(games: readonly SwitchGame[]): SwitchToTeamPlan | null {
  const ok = games.filter((g) => isSwitchableMatchId(g.matchId))
  if (ok.length === 0) return null
  const ends = ok.map((g) => new Date(g.gameEndAt).getTime()).filter(Number.isFinite)
  const starts = ok.map((g) => new Date(g.gameEndAt).getTime() - Math.max(0, g.duration || 0) * 1000).filter(Number.isFinite)
  if (ends.length === 0) return null
  return {
    kind: unplannedKind(ok.map((g) => g.queueType)),
    matchIds: [...new Set(ok.map((g) => g.matchId))],
    startedAt: new Date(Math.min(...starts)).toISOString(),
    endedAt: new Date(Math.max(...ends)).toISOString(),
  }
}

/** The local session after a switch, both ways. Pure. */
export function localAfterSwitch(direction: 'team' | 'solo', teamSessionId: string | null): { teamSessionId: string | null; teamPromptAnswer: TeamPromptAnswer | null } {
  return direction === 'team' && teamSessionId
    ? { teamSessionId, teamPromptAnswer: 'yes' }
    // Back to solo: the question is not asked again for this session.
    : { teamSessionId: null, teamPromptAnswer: 'no' }
}

export type RevertOutcome = 'reverted' | 'gone' | 'forbidden' | 'staff-only' | 'error'

/** How a server answer to revert_unplanned_team_session reads (NOT_FOUND: already deleted, the link is just cleared). */
export function revertOutcome(error: { message?: string; code?: string } | null | undefined): RevertOutcome {
  if (!error) return 'reverted'
  const m = `${error.code ?? ''} ${error.message ?? ''}`
  // Cyber US1: teammates already worked on it (joined, review, feedback): the staff only.
  if (/STAFF_ONLY/.test(m)) return 'staff-only'
  if (/NOT_FOUND|P0002/.test(m)) return 'gone'
  if (/FORBIDDEN|42501/.test(m)) return 'forbidden'
  return 'error'
}

/** What the teammates question shows (pushed by the main process as 'team-prompt:ask'). */
export interface TeamPromptAsk { sessionId: string; count: number; groupId: string; groupName: string }
export interface UnplannedGroupChoice { groupId: string; groupName: string; teammates: number }
export type UnplannedSwitchResult =
  | { ok: true; teamSessionId: string | null }
  | { ok: false; reason: 'offline' | 'no-games' | 'not-found' | 'too-many' | 'too-old' | 'not-available' | RevertOutcome }

/** Desktop only (the local sessions live on the PC): optional on the web build. */
export interface UnplannedTeamSessionApi {
  /** The server has the unplanned team sessions (I-10.2): false hides the Historique switch. */
  unplannedAvailable?: () => Promise<boolean>
  unplannedGroupChoices?: (localSessionId: string) => Promise<UnplannedGroupChoice[]>
  unplannedToTeam?: (localSessionId: string, groupId: string) => Promise<UnplannedSwitchResult>
  unplannedToSolo?: (ref: { localSessionId?: string; teamSessionId?: string }) => Promise<UnplannedSwitchResult>
  unplannedAnswer?: (localSessionId: string, yes: boolean, groupId: string | null) => Promise<UnplannedSwitchResult>
  onTeamPrompt?: (cb: (ask: TeamPromptAsk) => void) => () => void
}

/** The live team sessions the generic reporting sends every game to: never an unplanned one (only its own players' linked sessions feed it). */
export const reportableLiveSessions = <T extends { unplanned?: boolean | null }>(sessions: readonly T[]): T[] =>
  sessions.filter((s) => !s.unplanned)
