/**
 * Sessions d'équipe non planifiées (user request of 10/12/2026, docs/DECISIONS.md). The rules are pure and tested in
 * src/lib/unplannedTeamSessionCore.ts; this module does the I/O:
 *
 *  - switchToTeam / switchToSolo: the Historique edit. A local session becomes an unplanned team session of one of the
 *    player's groups (team_sessions.unplanned, migration 20261210170000): its games become the team session's games,
 *    their match data (MatchCache: Riot's, or the client / replay rebuild for customs) goes up for the whole group, so
 *    the stats of every member are computed like any team session. Switching back deletes that team session (its
 *    creator or the group's staff; the server checks).
 *  - afterSessionGame: after each game of a session. A linked session sends its new game to its team session; an
 *    automatic session with at least 2 teammates of a group on the player's side asks the question once
 *    (team-prompt:ask, answered by answerTeamPrompt).
 *  - endLinkedTeamSession: the local session ends (by hand or idle), its live team session ends with it.
 * Never throws to its callers: every failure is logged and reported as { ok: false }.
 */
import { getPrisma } from './database'
import { getSupabase, isCloudConfigured } from './cloud/supabase'
import { loadSessionMembers } from '../../src/lib/sessionRosterCore'
import {
  createUnplannedSession, endUnplannedSession, probeUnplannedServer, reportSessionGame, revertUnplannedSession,
} from '../../src/lib/teamSessionsCore'
import {
  bestGroup, createErrorReason, isSwitchableMatchId, withinUnplannedWindow, localAfterSwitch, planSwitchToTeam, revertOutcome, shouldAskTeamPrompt, teammatesOnMySide,
  type RevertOutcome,
} from '../../src/lib/unplannedTeamSessionCore'
import { uploadTeamMatchJson } from './teamMatchUpload'
import { getMatch } from './riotClient'
import { platformOfMatchId } from './gameCatchUpCore'

export interface TeamPromptAsk {
  sessionId: string
  /** Teammates of the group on the player's side (the player not counted). */
  count: number
  groupId: string
  groupName: string
}

export interface GroupChoice { groupId: string; groupName: string; /** Most teammates on my side over the session's games. */ teammates: number }

type Sender = (ask: TeamPromptAsk) => void
let sender: Sender | null = null
/** index.ts: how the question reaches the window. */
export function setTeamPromptSender(fn: Sender | null): void { sender = fn }

/** Asked once per session and app run while the answer is pending (the answer itself is stored on the session). */
const askedThisRun = new Set<string>()

async function uid(): Promise<string | null> {
  if (!isCloudConfigured()) return null
  const { data } = await getSupabase().auth.getUser().catch(() => ({ data: null as any }))
  return data?.user?.id ?? null
}

async function ownPuuids(): Promise<string[]> {
  const prisma = getPrisma()
  const user = await prisma.user.findFirst({ where: { isActive: true }, select: { id: true, puuid: true } })
  if (!user) return []
  const accounts = await prisma.account.findMany({ where: { userId: user.id }, select: { puuid: true } })
  return [user.puuid, ...accounts.map((a) => a.puuid)].filter((p): p is string => !!p)
}

/**
 * Audit I-10.2: the server has the unplanned team sessions (migration 20261210170000 applied). Ready is kept for the
 * run; missing is asked again after 10 minutes (the migration can land while the app runs); a network failure is not
 * kept and counts as not ready (no question that could only fail).
 */
let serverReady: { state: 'ready' | 'missing'; at: number } | null = null
const MISSING_RECHECK_MS = 10 * 60_000
export async function unplannedServerReady(): Promise<boolean> {
  if (!isCloudConfigured()) return false
  if (serverReady?.state === 'ready') return true
  if (serverReady?.state === 'missing' && Date.now() - serverReady.at < MISSING_RECHECK_MS) return false
  const state = await probeUnplannedServer(getSupabase())
  if (state !== 'unknown') serverReady = { state, at: Date.now() }
  return state === 'ready'
}

/** My groups (id, name). */
async function myGroups(me: string): Promise<Array<{ id: string; name: string }>> {
  const sb = getSupabase()
  const { data: rows } = await sb.from('group_members').select('group_id').eq('user_id', me)
  const ids = [...new Set((rows ?? []).map((r: any) => r.group_id as string))]
  if (ids.length === 0) return []
  const { data: groups } = await sb.from('groups').select('id, name').in('id', ids)
  return (groups ?? []).map((g: any) => ({ id: g.id as string, name: (g.name ?? '') as string }))
}

/** Each group's members (not the guests, not me): their verified puuids, each mapped to the person. */
async function groupPuuids(groupId: string, me: string): Promise<{ puuids: string[]; personOf: (p: string) => string }> {
  const members = await loadSessionMembers(getSupabase(), groupId)
  const owner = new Map<string, string>()
  for (const m of members) {
    if (!m.userId || m.guestId || m.userId === me) continue
    for (const p of [m.puuid, ...(m.accounts ?? []).map((a) => a.puuid)]) if (p) owner.set(p, m.userId)
  }
  return { puuids: [...owner.keys()], personOf: (p) => owner.get(p) ?? p }
}

async function matchOf(matchId: string): Promise<any | null> {
  const row = await getPrisma().matchCache.findUnique({ where: { matchId }, select: { matchJson: true } }).catch(() => null)
  if (!row?.matchJson) return null
  try { return JSON.parse(row.matchJson) } catch { return null }
}

/** The most teammates on my side in any of these games, per group of mine. */
async function choicesFor(matchIds: readonly string[], me: string): Promise<GroupChoice[]> {
  const [groups, own, matches] = await Promise.all([myGroups(me), ownPuuids(), Promise.all(matchIds.map(matchOf))])
  return Promise.all(groups.map(async (g) => {
    const { puuids, personOf } = await groupPuuids(g.id, me).catch(() => ({ puuids: [] as string[], personOf: (p: string) => p }))
    const teammates = Math.max(0, ...matches.map((m) => teammatesOnMySide(m, own, puuids, personOf).count))
    return { groupId: g.id, groupName: g.name, teammates }
  }))
}

/**
 * The match data of these games goes up to the team session's empty rows (customs: only this PC has it). 10/12 (user
 * bug): a game whose cache was cleared on this PC is read from Riot, else the session showed it « non récupérée » and
 * its stats never loaded; a custom Riot does not serve stays as it is. The platform comes from the match id (« EUW1_… »).
 */
async function uploadMatches(matchIds: readonly string[]): Promise<void> {
  const own = await ownPuuids()
  for (const id of matchIds) {
    const match = (await matchOf(id)) ?? (await getMatch(id, platformOfMatchId(id)).catch(() => null))
    if (!match) continue
    const side = teammatesOnMySide(match, own, []).teamId
    await uploadTeamMatchJson(id, match, side ?? undefined).catch(() => 0)
  }
}

async function sessionGames(localSessionId: string) {
  return getPrisma().session.findUnique({
    where: { id: localSessionId },
    select: {
      id: true, status: true, autoStarted: true, teamSessionId: true, teamPromptAnswer: true,
      games: { select: { matchId: true, queueType: true, gameEndAt: true, duration: true } },
    },
  })
}

/** Historique: the groups a session can go to, best first (teammates detected in its games). */
export async function groupChoicesForSession(localSessionId: string): Promise<GroupChoice[]> {
  try {
    const me = await uid()
    const s = await sessionGames(localSessionId)
    if (!me || !s) return []
    const ids = s.games.map((g) => g.matchId).filter(isSwitchableMatchId)
    return (await choicesFor(ids, me)).sort((a, b) => b.teammates - a.teammates)
  } catch (err) {
    console.warn('[unplanned] group choices failed:', (err as Error)?.message)
    return []
  }
}

export type SwitchResult = { ok: true; teamSessionId: string | null } | { ok: false; reason: 'offline' | 'no-games' | 'not-found' | 'too-many' | 'too-old' | 'not-available' | RevertOutcome }

/** Solo / automatic session → unplanned team session of `groupId` (the player's own session; the server checks the group). */
export async function switchToTeam(localSessionId: string, groupId: string): Promise<SwitchResult> {
  try {
    if (!(await uid())) return { ok: false, reason: 'offline' }
    const s = await sessionGames(localSessionId)
    if (!s) return { ok: false, reason: 'not-found' }
    const plan = planSwitchToTeam(s.games)
    if (!plan) return { ok: false, reason: 'no-games' }
    if (!(await unplannedServerReady())) return { ok: false, reason: 'not-available' }
    if (!withinUnplannedWindow(s.games)) return { ok: false, reason: 'too-old' }
    const live = s.status === 'active'
    const teamSessionId = await createUnplannedSession(getSupabase(), {
      groupId, kind: plan.kind, matchIds: plan.matchIds, startedAt: plan.startedAt, endedAt: live ? null : plan.endedAt, live,
    })
    await getPrisma().session.update({ where: { id: localSessionId }, data: localAfterSwitch('team', teamSessionId) })
    void uploadMatches(plan.matchIds)
    console.log(`[unplanned] session ${localSessionId} → team session ${teamSessionId} (${plan.matchIds.length} game(s), ${live ? 'live' : 'ended'})`)
    return { ok: true, teamSessionId }
  } catch (err) {
    console.warn('[unplanned] switch to team failed:', (err as Error)?.message)
    return { ok: false, reason: createErrorReason((err as Error)?.message) }
  }
}

/**
 * Unplanned team session → solo again. From the Historique, by the local session (its link) or by the team session
 * (a group's team header). Forbidden for a teammate who only joined it: the creator or the staff only.
 */
export async function switchToSolo(ref: { localSessionId?: string; teamSessionId?: string }): Promise<SwitchResult> {
  try {
    if (!(await uid())) return { ok: false, reason: 'offline' }
    const prisma = getPrisma()
    const local = ref.localSessionId ? await prisma.session.findUnique({ where: { id: ref.localSessionId }, select: { id: true, teamSessionId: true } }) : null
    const teamSessionId = ref.teamSessionId ?? local?.teamSessionId ?? null
    if (!teamSessionId) return { ok: false, reason: 'not-found' }
    const outcome = revertOutcome(await revertUnplannedSession(getSupabase(), teamSessionId))
    if (outcome === 'forbidden' || outcome === 'staff-only' || outcome === 'error') return { ok: false, reason: outcome }
    // Every local session of this PC linked to it is solo again (the question is not asked again).
    await prisma.session.updateMany({ where: { teamSessionId }, data: localAfterSwitch('solo', null) })
    console.log(`[unplanned] team session ${teamSessionId} → solo (${outcome})`)
    return { ok: true, teamSessionId: null }
  } catch (err) {
    console.warn('[unplanned] switch to solo failed:', (err as Error)?.message)
    return { ok: false, reason: 'error' }
  }
}

/** The answer to the teammates question. Yes: the running automatic session becomes a live unplanned team session. */
export async function answerTeamPrompt(localSessionId: string, yes: boolean, groupId: string | null): Promise<SwitchResult> {
  askedThisRun.delete(localSessionId)
  if (yes && groupId) return switchToTeam(localSessionId, groupId)
  await getPrisma().session.update({ where: { id: localSessionId }, data: { teamPromptAnswer: 'no' } }).catch(() => {})
  return { ok: true, teamSessionId: null }
}

/**
 * After a game of a local session got its match data (index.ts afterGameEnriched). A linked session sends the game to
 * its team session; an automatic session asks the question when 2 teammates of a group or more were on my side.
 */
export async function afterSessionGame(gameId: string, matchId: string): Promise<void> {
  try {
    if (!isSwitchableMatchId(matchId)) return
    const game = await getPrisma().game.findUnique({ where: { id: gameId }, select: { sessionId: true } })
    if (!game) return
    const s = await sessionGames(game.sessionId)
    if (!s) return
    const me = await uid()
    if (!me) return
    if (s.teamSessionId) {
      await reportSessionGame(getSupabase(), s.teamSessionId, matchId)
      await uploadMatches([matchId])
      return
    }
    if (askedThisRun.has(s.id)) return
    if (!(await unplannedServerReady())) return
    const best = bestGroup((await choicesFor([matchId], me)).map((c) => ({ ...c, count: c.teammates })))
    if (!best || !shouldAskTeamPrompt(s, best.count)) return
    askedThisRun.add(s.id)
    sender?.({ sessionId: s.id, count: best.count, groupId: best.groupId, groupName: best.groupName })
  } catch (err) {
    console.warn('[unplanned] after game failed:', (err as Error)?.message)
  }
}

/** The local session ended (by hand or idle): its live unplanned team session ends too. Never throws. */
export async function endLinkedTeamSession(localSessionId: string): Promise<void> {
  try {
    const s = await getPrisma().session.findUnique({ where: { id: localSessionId }, select: { teamSessionId: true } })
    if (!s?.teamSessionId || !(await uid())) return
    await endUnplannedSession(getSupabase(), s.teamSessionId)
  } catch (err) {
    // Already ended (a teammate's session ended first) or not allowed: nothing to do.
    console.warn('[unplanned] end linked team session:', (err as Error)?.message)
  }
}
